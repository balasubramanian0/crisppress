from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QDragEnterEvent, QDropEvent, QIcon, QPixmap
from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
    QFileDialog,
    QFrame,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QMainWindow,
    QMessageBox,
    QProgressBar,
    QPushButton,
    QScrollArea,
    QSlider,
    QVBoxLayout,
    QWidget,
)

from . import APP_NAME, __version__
from .dialogs import EditOutputDialog
from .estimator import estimate_output
from .ffmpeg_engine import find_ffmpeg_binary
from .format_utils import (
    build_output_filename,
    format_bytes,
    format_duration,
    format_eta,
    strip_extension,
    uid,
)
from .models import EncoderInfo, EncodingSettings, UpdateInfo, VideoItem
from .presets import (
    AUDIO_BITRATES,
    FPS_OPTIONS,
    PRESETS,
    RESOLUTION_OPTIONS,
    SPEED_PRESETS,
    TUNE_OPTIONS,
    VIDEO_EXTENSIONS,
    build_sample_items,
    describe_rf,
)
from .storage import load_prefs, save_prefs
from .updater import apply_update_and_restart
from .workers import (
    CompressQueueWorker,
    EncoderDetectWorker,
    ProbeWorker,
    UpdateCheckWorker,
    UpdateDownloadWorker,
)


def _resource_path(relative: str) -> str:
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
    return str(base / relative)


class CrispPressWindow(QMainWindow):
    def __init__(self) -> None:
        super().__init__()
        self.setWindowTitle(f"{APP_NAME} v{__version__}")
        self.resize(1340, 840)
        self.setMinimumSize(940, 620)
        self.setAcceptDrops(True)

        icon_path = _resource_path("assets/icon.png")
        if Path(icon_path).is_file():
            self.setWindowIcon(QIcon(icon_path))

        self.settings, self.master_locked, self.output_folder = load_prefs()
        self.ffmpeg_bin = find_ffmpeg_binary()
        self.available_encoders: list[EncoderInfo] = [
            EncoderInfo(id="libx264", label="CPU Multi-Core (x264)", short="CPU x264")
        ]
        self.fastest_encoder: EncoderInfo = self.available_encoders[0]

        self.queue: list[VideoItem] = []
        self.is_encoding = False
        self.update_info = UpdateInfo()
        self._row_widgets: dict[str, dict[str, object]] = {}
        self._updating_controls = False

        # Background workers
        self._detect_worker: EncoderDetectWorker | None = None
        self._probe_worker: ProbeWorker | None = None
        self._compress_worker: CompressQueueWorker | None = None
        self._update_check_worker: UpdateCheckWorker | None = None
        self._update_dl_worker: UpdateDownloadWorker | None = None

        self._build_ui()
        self._sync_controls_from_settings()
        self._refresh_queue_and_kpis()
        self._start_encoder_detection()

        # Quiet startup update check
        QTimer.singleShot(3500, lambda: self._check_updates(silent=True))

    # ------------------------------------------------------------------
    # UI Construction
    # ------------------------------------------------------------------
    def _build_ui(self) -> None:
        root = QWidget()
        self.setCentralWidget(root)
        outer = QVBoxLayout(root)
        outer.setContentsMargins(0, 0, 0, 0)
        outer.setSpacing(0)

        outer.addWidget(self._build_topbar())

        # Main split area
        body = QWidget()
        body_layout = QHBoxLayout(body)
        body_layout.setContentsMargins(20, 18, 20, 14)
        body_layout.setSpacing(18)

        body_layout.addWidget(self._build_left_pane(), 1)
        body_layout.addWidget(self._build_inspector(), 0)
        outer.addWidget(body, 1)

        outer.addWidget(self._build_action_dock())

    def _build_topbar(self) -> QFrame:
        bar = QFrame()
        bar.setObjectName("topbar")
        bar.setFixedHeight(58)
        layout = QHBoxLayout(bar)
        layout.setContentsMargins(20, 0, 20, 0)
        layout.setSpacing(12)

        logo_lbl = QLabel()
        logo_path = _resource_path("assets/icon.png")
        if Path(logo_path).is_file():
            pix = QPixmap(logo_path).scaled(32, 32, Qt.KeepAspectRatio, Qt.SmoothTransformation)
            logo_lbl.setPixmap(pix)
        layout.addWidget(logo_lbl)

        brand_col = QVBoxLayout()
        brand_col.setSpacing(0)
        name_lbl = QLabel(APP_NAME)
        name_lbl.setObjectName("brandName")
        tag_lbl = QLabel("Python Desktop · Full Background Speed")
        tag_lbl.setObjectName("brandTag")
        brand_col.addWidget(name_lbl)
        brand_col.addWidget(tag_lbl)
        layout.addLayout(brand_col)

        layout.addStretch()

        self.hw_badge = QLabel("Detecting GPU…")
        self.hw_badge.setObjectName("hwBadge")
        layout.addWidget(self.hw_badge)

        ver_badge = QLabel(f"v{__version__}")
        ver_badge.setObjectName("versionBadge")
        layout.addWidget(ver_badge)

        self.update_btn = QPushButton("Check Updates")
        self.update_btn.setObjectName("secondaryBtn")
        self.update_btn.setCursor(Qt.PointingHandCursor)
        self.update_btn.clicked.connect(self._on_update_button_clicked)
        layout.addWidget(self.update_btn)

        return bar

    def _build_left_pane(self) -> QWidget:
        pane = QWidget()
        layout = QVBoxLayout(pane)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(12)

        # Compact Hero
        hero_title = QLabel("Shrink class recordings without losing clarity.")
        hero_title.setObjectName("heroTitle")
        hero_sub = QLabel(
            "Runs at full native speed even when minimized — automatic GPU detection, original filenames preserved, and one-click compression."
        )
        hero_sub.setObjectName("heroSub")
        hero_sub.setWordWrap(True)
        layout.addWidget(hero_title)
        layout.addWidget(hero_sub)

        # Dropzone
        drop = QFrame()
        drop.setObjectName("dropzone")
        drop_l = QHBoxLayout(drop)
        drop_l.setContentsMargins(18, 16, 18, 16)
        drop_l.setSpacing(14)

        drop_text_col = QVBoxLayout()
        drop_text_col.setSpacing(2)
        dt = QLabel("Drop videos here or click Add Videos")
        dt.setStyleSheet("font-size: 14px; font-weight: 700; color: #f1f3f5; background: transparent;")
        ds = QLabel("Supports MP4, MKV, MOV, AVI, WebM · Keeps original filename by default")
        ds.setStyleSheet("font-size: 12px; color: #6e7785; background: transparent;")
        drop_text_col.addWidget(dt)
        drop_text_col.addWidget(ds)
        drop_l.addLayout(drop_text_col, 1)

        add_btn = QPushButton("Add Videos")
        add_btn.setObjectName("primaryBtn")
        add_btn.setCursor(Qt.PointingHandCursor)
        add_btn.clicked.connect(self._pick_videos)
        sample_btn = QPushButton("Load Samples")
        sample_btn.setObjectName("secondaryBtn")
        sample_btn.setCursor(Qt.PointingHandCursor)
        sample_btn.clicked.connect(self._load_samples)
        drop_l.addWidget(add_btn)
        drop_l.addWidget(sample_btn)
        layout.addWidget(drop)

        # Master Profile Lock bar
        self.lock_bar = QFrame()
        self.lock_bar.setObjectName("lockBar")
        self.lock_bar.setProperty("locked", "true" if self.master_locked else "false")
        lock_l = QHBoxLayout(self.lock_bar)
        lock_l.setContentsMargins(14, 10, 14, 10)
        lock_l.setSpacing(12)

        lock_text_col = QVBoxLayout()
        lock_text_col.setSpacing(2)
        lock_top = QHBoxLayout()
        lock_top.setSpacing(8)
        lt = QLabel("Master Profile Lock")
        lt.setStyleSheet("font-weight: 700; font-size: 13px; background: transparent;")
        self.lock_tag = QLabel("Constant for ALL videos")
        self.lock_tag.setObjectName("lockTag")
        lock_top.addWidget(lt)
        lock_top.addWidget(self.lock_tag)
        lock_top.addStretch()
        ld = QLabel("Applies the exact same quality, resolution, and audio to every video in your queue.")
        ld.setStyleSheet("color: #6e7785; font-size: 11.5px; background: transparent;")
        lock_text_col.addLayout(lock_top)
        lock_text_col.addWidget(ld)
        lock_l.addLayout(lock_text_col, 1)

        self.lock_check = QCheckBox("Lock")
        self.lock_check.setChecked(self.master_locked)
        self.lock_check.toggled.connect(self._on_lock_toggled)
        lock_l.addWidget(self.lock_check)
        layout.addWidget(self.lock_bar)

        # KPI Strip
        kpi_row = QHBoxLayout()
        kpi_row.setSpacing(10)
        self.kpi_count = self._make_kpi_card(kpi_row, "QUEUED VIDEOS", "0", "kpiValue")
        self.kpi_orig = self._make_kpi_card(kpi_row, "ORIGINAL TOTAL", "0 B", "kpiValue")
        self.kpi_est = self._make_kpi_card(kpi_row, "EST. OUTPUT", "0 B", "kpiValueAmber")
        self.kpi_saved = self._make_kpi_card(kpi_row, "EST. SPACE SAVED", "—", "kpiValueGreen")
        layout.addLayout(kpi_row)

        # Queue Panel
        q_panel = QFrame()
        q_panel.setObjectName("queuePanel")
        q_layout = QVBoxLayout(q_panel)
        q_layout.setContentsMargins(0, 0, 0, 0)
        q_layout.setSpacing(0)

        q_header = QFrame()
        q_header.setObjectName("panelHeader")
        qh_l = QHBoxLayout(q_header)
        qh_l.setContentsMargins(14, 10, 14, 10)
        self.queue_title_lbl = QLabel("Queued Videos (0)")
        self.queue_title_lbl.setStyleSheet("font-weight: 700; font-size: 13px; background: transparent;")
        qh_l.addWidget(self.queue_title_lbl)
        qh_l.addStretch()

        self.clear_done_btn = QPushButton("Clear Done")
        self.clear_done_btn.setObjectName("ghostBtn")
        self.clear_done_btn.clicked.connect(self._clear_done)
        self.clear_all_btn = QPushButton("Clear Queue")
        self.clear_all_btn.setObjectName("ghostBtn")
        self.clear_all_btn.clicked.connect(self._clear_all)
        qh_l.addWidget(self.clear_done_btn)
        qh_l.addWidget(self.clear_all_btn)
        q_layout.addWidget(q_header)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        self.queue_container = QWidget()
        self.queue_list_layout = QVBoxLayout(self.queue_container)
        self.queue_list_layout.setContentsMargins(12, 12, 12, 12)
        self.queue_list_layout.setSpacing(8)
        scroll.setWidget(self.queue_container)
        q_layout.addWidget(scroll, 1)

        layout.addWidget(q_panel, 1)
        return pane

    def _make_kpi_card(self, parent_layout: QHBoxLayout, label: str, initial: str, value_obj_name: str) -> QLabel:
        card = QFrame()
        card.setObjectName("kpiCard")
        cl = QVBoxLayout(card)
        cl.setContentsMargins(13, 10, 13, 10)
        cl.setSpacing(3)
        lbl = QLabel(label)
        lbl.setObjectName("kpiLabel")
        val = QLabel(initial)
        val.setObjectName(value_obj_name)
        cl.addWidget(lbl)
        cl.addWidget(val)
        parent_layout.addWidget(card, 1)
        return val

    def _build_inspector(self) -> QFrame:
        panel = QFrame()
        panel.setObjectName("inspectorPanel")
        panel.setFixedWidth(365)
        outer = QVBoxLayout(panel)
        outer.setContentsMargins(0, 0, 0, 0)
        outer.setSpacing(0)

        head = QFrame()
        head.setObjectName("panelHeader")
        hl = QHBoxLayout(head)
        hl.setContentsMargins(14, 12, 14, 12)
        title = QLabel("Master Profile")
        title.setStyleSheet("font-size: 14px; font-weight: 700; background: transparent;")
        self.profile_badge = QLabel("RF 25 · Auto")
        self.profile_badge.setObjectName("lockTag")
        hl.addWidget(title)
        hl.addStretch()
        hl.addWidget(self.profile_badge)
        outer.addWidget(head)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        inner = QWidget()
        il = QVBoxLayout(inner)
        il.setContentsMargins(14, 12, 14, 14)
        il.setSpacing(10)

        # Presets
        p_sec = QLabel("PRESET LIBRARY")
        p_sec.setObjectName("sectionLabel")
        il.addWidget(p_sec)

        self.preset_buttons: dict[str, QPushButton] = {}
        for preset in PRESETS:
            btn = QPushButton(f"{preset.name}   [{preset.tag}]\n{preset.description}")
            btn.setObjectName("presetCard")
            btn.setCursor(Qt.PointingHandCursor)
            btn.clicked.connect(lambda _checked=False, p=preset: self._apply_preset(p.id))
            self.preset_buttons[preset.id] = btn
            il.addWidget(btn)

        # Source type
        st_sec = QLabel("SOURCE TYPE")
        st_sec.setObjectName("sectionLabel")
        il.addWidget(st_sec)
        st_row = QHBoxLayout()
        st_row.setSpacing(6)
        self.btn_type_screen = QPushButton("Screen / Class")
        self.btn_type_screen.setObjectName("segBtn")
        self.btn_type_screen.clicked.connect(lambda: self._set_content_type("screen"))
        self.btn_type_camera = QPushButton("Camera / Live")
        self.btn_type_camera.setObjectName("segBtn")
        self.btn_type_camera.clicked.connect(lambda: self._set_content_type("camera"))
        st_row.addWidget(self.btn_type_screen)
        st_row.addWidget(self.btn_type_camera)
        il.addLayout(st_row)

        # Video encoding
        v_sec = QLabel("VIDEO QUALITY")
        v_sec.setObjectName("sectionLabel")
        il.addWidget(v_sec)

        il.addWidget(self._small_label("Video Encoder"))
        self.encoder_combo = QComboBox()
        self.encoder_combo.addItem("Auto Fastest (GPU/CPU)", "auto")
        self.encoder_combo.currentIndexChanged.connect(self._on_control_changed)
        il.addWidget(self.encoder_combo)

        rf_row = QHBoxLayout()
        rf_row.addWidget(self._small_label("Constant Quality (RF)"))
        rf_row.addStretch()
        self.rf_desc_lbl = QLabel("Lecture Crisp")
        self.rf_desc_lbl.setStyleSheet("font-size: 11.5px; font-weight: 600; color: #f1f3f5;")
        self.rf_num_lbl = QLabel("25")
        self.rf_num_lbl.setObjectName("rfNumber")
        rf_row.addWidget(self.rf_desc_lbl)
        rf_row.addSpacing(6)
        rf_row.addWidget(self.rf_num_lbl)
        il.addLayout(rf_row)

        self.rf_slider = QSlider(Qt.Horizontal)
        self.rf_slider.setRange(14, 36)
        self.rf_slider.setValue(25)
        self.rf_slider.valueChanged.connect(self._on_rf_changed)
        il.addWidget(self.rf_slider)

        rf_hint = QLabel("Lower = sharper & larger · Higher = smaller. RF 25 is ideal for class recordings.")
        rf_hint.setStyleSheet("color: #6e7785; font-size: 11px;")
        rf_hint.setWordWrap(True)
        il.addWidget(rf_hint)

        row1 = QHBoxLayout()
        row1.setSpacing(8)
        c1 = QVBoxLayout()
        c1.addWidget(self._small_label("Speed Preset"))
        self.speed_combo = QComboBox()
        for sid, slabel, _, _ in SPEED_PRESETS:
            self.speed_combo.addItem(slabel, sid)
        self.speed_combo.currentIndexChanged.connect(self._on_control_changed)
        c1.addWidget(self.speed_combo)
        c2 = QVBoxLayout()
        c2.addWidget(self._small_label("Tune (CPU x264)"))
        self.tune_combo = QComboBox()
        for tid, tlabel in TUNE_OPTIONS:
            self.tune_combo.addItem(tlabel, tid)
        self.tune_combo.currentIndexChanged.connect(self._on_control_changed)
        c2.addWidget(self.tune_combo)
        row1.addLayout(c1)
        row1.addLayout(c2)
        il.addLayout(row1)

        row2 = QHBoxLayout()
        row2.setSpacing(8)
        c3 = QVBoxLayout()
        c3.addWidget(self._small_label("Max Resolution"))
        self.res_combo = QComboBox()
        for rid, rlabel, _, _ in RESOLUTION_OPTIONS:
            self.res_combo.addItem(rlabel, rid)
        self.res_combo.currentIndexChanged.connect(self._on_control_changed)
        c3.addWidget(self.res_combo)
        c4 = QVBoxLayout()
        c4.addWidget(self._small_label("Frame Rate"))
        self.fps_combo = QComboBox()
        for fid, flabel, _, _ in FPS_OPTIONS:
            self.fps_combo.addItem(flabel, fid)
        self.fps_combo.currentIndexChanged.connect(self._on_control_changed)
        c4.addWidget(self.fps_combo)
        row2.addLayout(c3)
        row2.addLayout(c4)
        il.addLayout(row2)

        il.addWidget(self._small_label("Format"))
        self.container_combo = QComboBox()
        self.container_combo.addItem("MP4 (Best compatibility)", "mp4")
        self.container_combo.addItem("MKV", "mkv")
        self.container_combo.currentIndexChanged.connect(self._on_control_changed)
        il.addWidget(self.container_combo)

        # Audio
        a_sec = QLabel("AUDIO")
        a_sec.setObjectName("sectionLabel")
        il.addWidget(a_sec)

        row3 = QHBoxLayout()
        row3.setSpacing(8)
        ca1 = QVBoxLayout()
        ca1.addWidget(self._small_label("Codec"))
        self.audio_codec_combo = QComboBox()
        self.audio_codec_combo.addItem("AAC (Auto copy if AAC)", "aac")
        self.audio_codec_combo.addItem("Copy (Original)", "copy")
        self.audio_codec_combo.currentIndexChanged.connect(self._on_control_changed)
        ca1.addWidget(self.audio_codec_combo)
        ca2 = QVBoxLayout()
        ca2.addWidget(self._small_label("Bitrate"))
        self.audio_br_combo = QComboBox()
        for br in AUDIO_BITRATES:
            self.audio_br_combo.addItem(f"{br} kbps", br)
        self.audio_br_combo.currentIndexChanged.connect(self._on_control_changed)
        ca2.addWidget(self.audio_br_combo)
        row3.addLayout(ca1)
        row3.addLayout(ca2)
        il.addLayout(row3)

        il.addWidget(self._small_label("Channels"))
        self.audio_ch_combo = QComboBox()
        self.audio_ch_combo.addItem("Mono (Best for Voice / Classes)", "mono")
        self.audio_ch_combo.addItem("Stereo", "stereo")
        self.audio_ch_combo.addItem("Same as Source", "source")
        self.audio_ch_combo.currentIndexChanged.connect(self._on_control_changed)
        il.addWidget(self.audio_ch_combo)

        # Background sleep guard
        self.sleep_check = QCheckBox("Keep PC awake while compressing")
        self.sleep_check.setChecked(self.settings.prevent_sleep)
        self.sleep_check.toggled.connect(self._on_control_changed)
        il.addWidget(self.sleep_check)

        il.addStretch()
        scroll.setWidget(inner)
        outer.addWidget(scroll, 1)
        return panel

    def _build_action_dock(self) -> QFrame:
        dock = QFrame()
        dock.setObjectName("actionDock")
        dock.setFixedHeight(66)
        layout = QHBoxLayout(dock)
        layout.setContentsMargins(20, 0, 20, 0)
        layout.setSpacing(12)

        save_lbl = QLabel("Save As")
        save_lbl.setStyleSheet("font-weight: 700; color: #a0a8b4; background: transparent;")
        layout.addWidget(save_lbl)

        self.output_edit = QLineEdit(self.output_folder)
        self.output_edit.setPlaceholderText("D:\\Compressed Classes")
        self.output_edit.setStyleSheet("font-family: 'Cascadia Mono', Consolas, monospace; font-size: 12px;")
        self.output_edit.textChanged.connect(self._on_output_folder_changed)
        layout.addWidget(self.output_edit, 1)

        choose_btn = QPushButton("Choose Folder")
        choose_btn.setObjectName("secondaryBtn")
        choose_btn.setCursor(Qt.PointingHandCursor)
        choose_btn.clicked.connect(self._pick_output_folder)
        layout.addWidget(choose_btn)

        layout.addSpacing(10)

        self.dock_summary = QLabel("")
        self.dock_summary.setObjectName("statusBanner")
        layout.addWidget(self.dock_summary)

        self.compress_btn = QPushButton("Compress")
        self.compress_btn.setObjectName("primaryBtn")
        self.compress_btn.setMinimumWidth(120)
        self.compress_btn.setCursor(Qt.PointingHandCursor)
        self.compress_btn.clicked.connect(self._on_compress_or_stop)
        layout.addWidget(self.compress_btn)

        return dock

    def _small_label(self, text: str) -> QLabel:
        lbl = QLabel(text)
        lbl.setStyleSheet("font-size: 11.5px; color: #a0a8b4; font-weight: 600;")
        return lbl

    # ------------------------------------------------------------------
    # Drag & Drop
    # ------------------------------------------------------------------
    def dragEnterEvent(self, event: QDragEnterEvent) -> None:
        if event.mimeData().hasUrls():
            event.acceptProposedAction()

    def dropEvent(self, event: QDropEvent) -> None:
        paths = [
            url.toLocalFile()
            for url in event.mimeData().urls()
            if url.isLocalFile() and url.toLocalFile().lower().endswith(VIDEO_EXTENSIONS)
        ]
        if paths:
            self._add_file_paths(paths)

    # ------------------------------------------------------------------
    # Encoder Detection & Settings Sync
    # ------------------------------------------------------------------
    def _start_encoder_detection(self) -> None:
        self._detect_worker = EncoderDetectWorker(self.ffmpeg_bin)
        self._detect_worker.finished_detect.connect(self._on_encoders_detected)
        self._detect_worker.start()

    def _on_encoders_detected(self, available: list[EncoderInfo], fastest: EncoderInfo) -> None:
        self.available_encoders = available
        self.fastest_encoder = fastest
        self.hw_badge.setText(fastest.short)

        self._updating_controls = True
        prev = self.settings.encoder
        self.encoder_combo.clear()
        self.encoder_combo.addItem(f"Auto Fastest ({fastest.short})", "auto")
        for enc in available:
            self.encoder_combo.addItem(enc.label, enc.id)
        idx = self.encoder_combo.findData(prev)
        self.encoder_combo.setCurrentIndex(idx if idx >= 0 else 0)
        self._updating_controls = False
        self._update_profile_badge()

    def _active_encoder_short(self) -> str:
        if self.settings.encoder == "auto":
            return self.fastest_encoder.short
        for enc in self.available_encoders:
            if enc.id == self.settings.encoder:
                return enc.short
        return self.fastest_encoder.short

    def _update_profile_badge(self) -> None:
        self.profile_badge.setText(f"RF {self.settings.rf} · {self._active_encoder_short()}")

    def _sync_controls_from_settings(self) -> None:
        self._updating_controls = True
        s = self.settings

        for pid, btn in self.preset_buttons.items():
            btn.setProperty("active", "true" if s.preset_id == pid else "false")
            btn.style().unpolish(btn)
            btn.style().polish(btn)

        self.btn_type_screen.setProperty("active", "true" if s.content_type == "screen" else "false")
        self.btn_type_camera.setProperty("active", "true" if s.content_type == "camera" else "false")
        for b in (self.btn_type_screen, self.btn_type_camera):
            b.style().unpolish(b)
            b.style().polish(b)

        self.rf_slider.setValue(int(s.rf))
        self.rf_num_lbl.setText(str(int(s.rf)))
        self.rf_desc_lbl.setText(describe_rf(int(s.rf)))

        self.speed_combo.setCurrentIndex(max(0, self.speed_combo.findData(s.speed_preset)))
        self.tune_combo.setCurrentIndex(max(0, self.tune_combo.findData(s.tune)))
        self.res_combo.setCurrentIndex(max(0, self.res_combo.findData(s.resolution)))
        self.fps_combo.setCurrentIndex(max(0, self.fps_combo.findData(s.fps)))
        self.container_combo.setCurrentIndex(max(0, self.container_combo.findData(s.container)))
        self.audio_codec_combo.setCurrentIndex(max(0, self.audio_codec_combo.findData(s.audio_codec)))
        self.audio_br_combo.setCurrentIndex(max(0, self.audio_br_combo.findData(int(s.audio_bitrate))))
        self.audio_ch_combo.setCurrentIndex(max(0, self.audio_ch_combo.findData(s.audio_channels)))
        self.sleep_check.setChecked(bool(s.prevent_sleep))

        is_copy = s.audio_codec == "copy"
        self.audio_br_combo.setEnabled(not is_copy)
        self.audio_ch_combo.setEnabled(not is_copy)

        self._update_profile_badge()
        self._updating_controls = False

    def _apply_preset(self, preset_id: str) -> None:
        preset = next((p for p in PRESETS if p.id == preset_id), None)
        if not preset:
            return
        self.settings = self.settings.copy(preset_id=preset.id, **preset.settings)
        save_prefs(self.settings, self.master_locked, self.output_folder)
        self._sync_controls_from_settings()
        self._refresh_queue_and_kpis()

    def _set_content_type(self, value: str) -> None:
        self.settings.content_type = value
        save_prefs(self.settings, self.master_locked, self.output_folder)
        self._sync_controls_from_settings()
        self._refresh_queue_and_kpis()

    def _on_rf_changed(self, value: int) -> None:
        if self._updating_controls:
            return
        self.settings.rf = int(value)
        self.settings.preset_id = "custom"
        self.rf_num_lbl.setText(str(int(value)))
        self.rf_desc_lbl.setText(describe_rf(int(value)))
        self._update_profile_badge()
        save_prefs(self.settings, self.master_locked, self.output_folder)
        self._refresh_queue_and_kpis()

    def _on_control_changed(self) -> None:
        if self._updating_controls:
            return
        self.settings.encoder = str(self.encoder_combo.currentData() or "auto")
        self.settings.speed_preset = str(self.speed_combo.currentData() or "fast")
        self.settings.tune = str(self.tune_combo.currentData() or "stillimage")
        self.settings.resolution = str(self.res_combo.currentData() or "1080p")
        self.settings.fps = str(self.fps_combo.currentData() or "30")
        self.settings.container = str(self.container_combo.currentData() or "mp4")
        self.settings.audio_codec = str(self.audio_codec_combo.currentData() or "aac")
        self.settings.audio_bitrate = int(self.audio_br_combo.currentData() or 96)
        self.settings.audio_channels = str(self.audio_ch_combo.currentData() or "mono")
        self.settings.prevent_sleep = self.sleep_check.isChecked()
        self.settings.preset_id = "custom"

        is_copy = self.settings.audio_codec == "copy"
        self.audio_br_combo.setEnabled(not is_copy)
        self.audio_ch_combo.setEnabled(not is_copy)

        save_prefs(self.settings, self.master_locked, self.output_folder)
        self._update_profile_badge()
        self._refresh_queue_and_kpis()

    def _on_lock_toggled(self, checked: bool) -> None:
        self.master_locked = checked
        self.lock_bar.setProperty("locked", "true" if checked else "false")
        self.lock_bar.style().unpolish(self.lock_bar)
        self.lock_bar.style().polish(self.lock_bar)
        self.lock_tag.setText("Constant for ALL videos" if checked else "Per-video custom allowed")
        save_prefs(self.settings, self.master_locked, self.output_folder)
        self._refresh_queue_and_kpis()

    def _on_output_folder_changed(self, text: str) -> None:
        self.output_folder = text.strip()
        save_prefs(self.settings, self.master_locked, self.output_folder)

    # ------------------------------------------------------------------
    # Queue Actions
    # ------------------------------------------------------------------
    def _pick_videos(self) -> None:
        files, _ = QFileDialog.getOpenFileNames(
            self,
            "Select videos to compress",
            str(Path.home() / "Videos"),
            "Videos (*.mp4 *.mkv *.mov *.avi *.webm *.m4v *.wmv *.flv)",
        )
        if files:
            self._add_file_paths(files)

    def _add_file_paths(self, paths: list[str]) -> None:
        if any(q.is_sample for q in self.queue):
            self.queue = [q for q in self.queue if not q.is_sample]

        added_for_probe: list[tuple[str, str]] = []
        for raw_path in paths:
            p = Path(raw_path)
            if not p.is_file():
                continue
            item = VideoItem(
                id=uid(),
                name=p.name,
                size=p.stat().st_size,
                file_path=str(p),
            )
            self.queue.append(item)
            added_for_probe.append((item.id, item.file_path))

        self._refresh_queue_and_kpis()
        if added_for_probe:
            self._probe_worker = ProbeWorker(added_for_probe, self.ffmpeg_bin)
            self._probe_worker.probed.connect(self._on_video_probed)
            self._probe_worker.start()

    def _on_video_probed(self, item_id: str, meta: dict[str, object]) -> None:
        for item in self.queue:
            if item.id == item_id:
                item.duration = float(meta.get("duration", 0.0) or 0.0)
                item.width = int(meta.get("width", 1920) or 1920)
                item.height = int(meta.get("height", 1080) or 1080)
                item.fps = int(meta.get("fps", 30) or 30)
                item.audio_codec = str(meta.get("audio_codec", "") or "")
                break
        self._refresh_queue_and_kpis()

    def _load_samples(self) -> None:
        existing = {q.id for q in self.queue}
        for s in build_sample_items():
            if s.id not in existing:
                self.queue.append(s)
        self._refresh_queue_and_kpis()

    def _pick_output_folder(self) -> None:
        start_dir = self.output_folder if self.output_folder and Path(self.output_folder).exists() else str(Path.home())
        folder = QFileDialog.getExistingDirectory(self, "Choose Save As folder", start_dir)
        if folder:
            self.output_folder = folder
            self.output_edit.setText(folder)
            save_prefs(self.settings, self.master_locked, self.output_folder)

    def _clear_done(self) -> None:
        self.queue = [q for q in self.queue if q.status != "done"]
        self._refresh_queue_and_kpis()

    def _clear_all(self) -> None:
        if self.is_encoding:
            return
        self.queue.clear()
        self._refresh_queue_and_kpis()

    def _remove_item(self, item_id: str) -> None:
        self.queue = [q for q in self.queue if q.id != item_id or q.status == "encoding"]
        self._refresh_queue_and_kpis()

    def _open_item_folder(self, item_id: str) -> None:
        item = next((q for q in self.queue if q.id == item_id), None)
        if not item or not item.output_file_path:
            return
        folder = str(Path(item.output_file_path).parent)
        if sys.platform == "win32":
            os.startfile(folder)  # type: ignore[attr-defined]
        elif sys.platform == "darwin":
            subprocess.Popen(["open", folder])
        else:
            subprocess.Popen(["xdg-open", folder])

    def _edit_item(self, item_id: str) -> None:
        item = next((q for q in self.queue if q.id == item_id), None)
        if not item or item.status == "encoding":
            return
        dlg = EditOutputDialog(self, item, self.settings, self.master_locked)
        if dlg.exec() != EditOutputDialog.Accepted:
            return
        if dlg.reset_requested:
            item.override.clear()
            self._refresh_queue_and_kpis()
            return

        vals = dlg.values()
        orig_base = strip_extension(item.name)
        entered = str(vals["custom_name"])
        item.custom_output_name = entered if entered and entered != orig_base else ""

        new_rf = int(vals["rf"])
        new_res = str(vals["resolution"])
        new_fps = str(vals["fps"])
        new_br = int(vals["audio_bitrate"])
        changed_q = (
            new_rf != self.settings.rf
            or new_res != self.settings.resolution
            or new_fps != self.settings.fps
            or new_br != self.settings.audio_bitrate
        )
        if changed_q:
            item.override = {
                "rf": new_rf,
                "resolution": new_res,
                "fps": new_fps,
                "audio_bitrate": new_br,
            }
            self.master_locked = False
            self.lock_check.setChecked(False)
        self._refresh_queue_and_kpis()

    # ------------------------------------------------------------------
    # Render Queue & KPIs
    # ------------------------------------------------------------------
    def _refresh_queue_and_kpis(self) -> None:
        total_in = 0
        total_out = 0.0
        done_count = 0
        real_count = 0

        for item in self.queue:
            eff = item.effective_settings(self.settings, self.master_locked)
            est = estimate_output(item, eff)
            total_in += item.size
            total_out += float(item.actual_size) if (item.status == "done" and item.actual_size) else est.est_bytes
            if item.status == "done":
                done_count += 1
            if not item.is_sample and item.file_path:
                real_count += 1

        saved_bytes = max(0.0, total_in - total_out)
        saved_pct = round((saved_bytes / total_in) * 100) if total_in > 0 else 0

        self.kpi_count.setText(str(len(self.queue)))
        self.kpi_orig.setText(format_bytes(total_in))
        self.kpi_est.setText(f"~{format_bytes(total_out)}" if self.queue else "0 B")
        self.kpi_saved.setText(f"{saved_pct}% · {format_bytes(saved_bytes)}" if self.queue else "—")
        self.queue_title_lbl.setText(f"Queued Videos ({len(self.queue)})")

        self.clear_done_btn.setVisible(done_count > 0)
        self.clear_all_btn.setVisible(len(self.queue) > 0)
        self.clear_all_btn.setEnabled(not self.is_encoding)

        if self.queue:
            self.dock_summary.setText(
                f"{len(self.queue)} file{'s' if len(self.queue) != 1 else ''} · Save {format_bytes(saved_bytes)} ({saved_pct}%)"
            )
        else:
            self.dock_summary.setText("")

        if self.is_encoding:
            self.compress_btn.setText("Stop")
            self.compress_btn.setObjectName("dangerBtn")
            self.compress_btn.setEnabled(True)
        else:
            self.compress_btn.setText("Compress")
            self.compress_btn.setObjectName("primaryBtn")
            self.compress_btn.setEnabled(real_count > 0)
        self.compress_btn.style().unpolish(self.compress_btn)
        self.compress_btn.style().polish(self.compress_btn)

        # Clear existing queue row widgets
        self._row_widgets.clear()
        while self.queue_list_layout.count():
            child = self.queue_list_layout.takeAt(0)
            w = child.widget()
            if w is not None:
                w.deleteLater()

        if not self.queue:
            empty = QLabel(
                "No videos added yet.\n\n"
                "Click Add Videos above or drag & drop files here.\n"
                "Every output keeps its original filename automatically — click Edit to rename."
            )
            empty.setAlignment(Qt.AlignCenter)
            empty.setStyleSheet("color: #6e7785; padding: 48px 18px; font-size: 13px;")
            self.queue_list_layout.addWidget(empty)
            self.queue_list_layout.addStretch()
            return

        for item in self.queue:
            self.queue_list_layout.addWidget(self._build_queue_row(item))
        self.queue_list_layout.addStretch()

    def _build_queue_row(self, item: VideoItem) -> QFrame:
        eff = item.effective_settings(self.settings, self.master_locked)
        est = estimate_output(item, eff)
        out_name = build_output_filename(item.name, eff, item.custom_output_name)
        is_renamed = out_name != build_output_filename(item.name, eff)
        has_override = not self.master_locked and bool(item.override)
        out_size = float(item.actual_size) if (item.status == "done" and item.actual_size) else est.est_bytes
        saved_pct = max(0, round((1.0 - out_size / max(1, item.size)) * 100))

        row = QFrame()
        row.setObjectName("queueRow")
        rl = QHBoxLayout(row)
        rl.setContentsMargins(12, 10, 12, 10)
        rl.setSpacing(12)

        res_badge = QLabel(f"{item.height or 1080}p")
        res_badge.setObjectName("resBadge")
        res_badge.setFixedSize(62, 42)
        res_badge.setAlignment(Qt.AlignCenter)
        rl.addWidget(res_badge)

        mid = QVBoxLayout()
        mid.setSpacing(4)

        top = QHBoxLayout()
        top.setSpacing(7)
        name_lbl = QLabel(out_name)
        name_lbl.setStyleSheet("font-weight: 700; font-size: 13px; color: #f1f3f5;")
        top.addWidget(name_lbl)
        if is_renamed:
            t = QLabel("Renamed")
            t.setObjectName("tagChip")
            top.addWidget(t)
        if item.is_sample:
            t = QLabel("Sample")
            t.setObjectName("tagChip")
            top.addWidget(t)
        if has_override:
            t = QLabel(f"Custom · RF {eff.rf}")
            t.setObjectName("tagChipAmber")
            top.addWidget(t)

        status_map = {
            "queued": ("Queued", "statusQueued"),
            "encoding": (f"{item.progress}%", "statusEncoding"),
            "done": ("Done", "statusDone"),
            "error": ("Failed", "statusError"),
        }
        s_text, s_obj = status_map.get(item.status, ("Queued", "statusQueued"))
        status_lbl = QLabel(s_text)
        status_lbl.setObjectName(s_obj)
        top.addWidget(status_lbl)
        top.addStretch()
        mid.addLayout(top)

        meta = QHBoxLayout()
        meta.setSpacing(10)
        prefix = "" if item.status == "done" else "~"
        meta_txt = QLabel(
            f"{item.width}x{item.height}  ·  {format_duration(item.duration)}  ·  "
            f"{format_bytes(item.size)} → {prefix}{format_bytes(out_size)}"
        )
        meta_txt.setStyleSheet("color: #8f98a6; font-size: 12px; font-family: 'Cascadia Mono', Consolas, monospace;")
        save_chip = QLabel(f"-{saved_pct}%")
        save_chip.setObjectName("saveChip")
        eng_lbl = QLabel(f"{item.used_engine or self._active_encoder_short()} · RF {eff.rf} · {eff.resolution}")
        eng_lbl.setStyleSheet("color: #6e7785; font-size: 11px; font-family: 'Cascadia Mono', Consolas, monospace;")
        meta.addWidget(meta_txt)
        meta.addWidget(save_chip)
        meta.addWidget(eng_lbl)
        meta.addStretch()
        mid.addLayout(meta)

        prog_bar = QProgressBar()
        prog_bar.setRange(0, 100)
        prog_bar.setTextVisible(False)
        prog_bar.setValue(100 if item.status == "done" else item.progress)
        prog_bar.setProperty("done", "true" if item.status == "done" else "false")
        prog_bar.setVisible(item.status in ("encoding", "done"))
        mid.addWidget(prog_bar)

        note_lbl = QLabel(item.error if item.status == "error" else item.status_note)
        note_lbl.setStyleSheet(
            "color: #f28d8d; font-size: 11.5px;" if item.status == "error" else "color: #a0a8b4; font-size: 11.5px;"
        )
        note_lbl.setVisible(bool(note_lbl.text()))
        mid.addWidget(note_lbl)

        rl.addLayout(mid, 1)

        # Row buttons
        btns = QHBoxLayout()
        btns.setSpacing(6)
        if item.status == "done" and item.output_file_path:
            open_btn = QPushButton("Open")
            open_btn.setObjectName("iconBtn")
            open_btn.clicked.connect(lambda _c=False, i=item.id: self._open_item_folder(i))
            btns.addWidget(open_btn)

        edit_btn = QPushButton("Edit")
        edit_btn.setObjectName("iconBtn")
        edit_btn.setEnabled(item.status != "encoding")
        edit_btn.clicked.connect(lambda _c=False, i=item.id: self._edit_item(i))
        btns.addWidget(edit_btn)

        del_btn = QPushButton("Remove")
        del_btn.setObjectName("iconBtnDanger")
        del_btn.setEnabled(item.status != "encoding")
        del_btn.clicked.connect(lambda _c=False, i=item.id: self._remove_item(i))
        btns.addWidget(del_btn)
        rl.addLayout(btns)

        self._row_widgets[item.id] = {
            "status": status_lbl,
            "progress": prog_bar,
            "note": note_lbl,
        }
        return row

    # ------------------------------------------------------------------
    # Compression Control
    # ------------------------------------------------------------------
    def _on_compress_or_stop(self) -> None:
        if self.is_encoding:
            if self._compress_worker:
                self._compress_worker.cancel()
            return

        targets = [q for q in self.queue if not q.is_sample and q.file_path and q.status != "done"]
        if not targets:
            QMessageBox.information(self, APP_NAME, "Please add real video files before compressing.")
            return

        jobs = [(item, item.effective_settings(self.settings, self.master_locked)) for item in targets]
        self.is_encoding = True
        self._refresh_queue_and_kpis()

        self._compress_worker = CompressQueueWorker(
            jobs=jobs,
            output_folder=self.output_folder,
            ffmpeg_bin=self.ffmpeg_bin,
            available_encoders=self.available_encoders,
            fastest_encoder=self.fastest_encoder,
            prevent_sleep=self.settings.prevent_sleep,
        )
        self._compress_worker.item_started.connect(self._on_item_started)
        self._compress_worker.item_progress.connect(self._on_item_progress)
        self._compress_worker.item_done.connect(self._on_item_done)
        self._compress_worker.item_error.connect(self._on_item_error)
        self._compress_worker.item_cancelled.connect(self._on_item_cancelled)
        self._compress_worker.queue_finished.connect(self._on_queue_finished)
        self._compress_worker.start()

    def _on_item_started(self, item_id: str, engine_short: str) -> None:
        item = next((q for q in self.queue if q.id == item_id), None)
        if not item:
            return
        item.status = "encoding"
        item.progress = 1
        item.used_engine = engine_short
        item.error = ""
        item.status_note = f"Starting {engine_short} at full background priority…"
        self._refresh_queue_and_kpis()

    def _on_item_progress(
        self,
        item_id: str,
        pct: int,
        processed: float,
        duration: float,
        speed: str,
        fps: str,
        eta: float,
        engine_short: str,
    ) -> None:
        item = next((q for q in self.queue if q.id == item_id), None)
        if not item:
            return
        item.progress = pct
        item.used_engine = engine_short
        parts = [engine_short, f"{pct}%"]
        if duration > 0 and processed > 0:
            parts.append(f"{format_duration(processed)} / {format_duration(duration)}")
        if speed:
            parts.append(f"{speed} speed")
        if fps:
            parts.append(f"{fps} fps")
        if eta > 1:
            parts.append(f"~{format_eta(eta)} left")
        item.status_note = " · ".join(parts)

        widgets = self._row_widgets.get(item_id)
        if widgets:
            widgets["status"].setText(f"{pct}%")  # type: ignore[attr-defined]
            widgets["progress"].setVisible(True)  # type: ignore[attr-defined]
            widgets["progress"].setValue(pct)  # type: ignore[attr-defined]
            widgets["note"].setText(item.status_note)  # type: ignore[attr-defined]
            widgets["note"].setVisible(True)  # type: ignore[attr-defined]

    def _on_item_done(self, item_id: str, out_path: str, out_size: int, engine_short: str) -> None:
        item = next((q for q in self.queue if q.id == item_id), None)
        if not item:
            return
        item.status = "done"
        item.progress = 100
        item.output_file_path = out_path
        item.actual_size = out_size
        item.used_engine = engine_short
        item.status_note = f"Saved to {out_path} ({engine_short})"
        self._refresh_queue_and_kpis()

    def _on_item_error(self, item_id: str, err: str) -> None:
        item = next((q for q in self.queue if q.id == item_id), None)
        if not item:
            return
        item.status = "error"
        item.error = err
        self._refresh_queue_and_kpis()

    def _on_item_cancelled(self, item_id: str) -> None:
        item = next((q for q in self.queue if q.id == item_id), None)
        if not item:
            return
        item.status = "queued"
        item.progress = 0
        item.status_note = ""
        self._refresh_queue_and_kpis()

    def _on_queue_finished(self, cancelled: bool) -> None:
        self.is_encoding = False
        self._refresh_queue_and_kpis()
        if not cancelled:
            done = sum(1 for q in self.queue if q.status == "done")
            if done > 0:
                QMessageBox.information(
                    self,
                    APP_NAME,
                    f"Finished compressing {done} video{'s' if done != 1 else ''}.\nSaved in: {self.output_folder}",
                )

    # ------------------------------------------------------------------
    # Auto-Updater
    # ------------------------------------------------------------------
    def _on_update_button_clicked(self) -> None:
        st = self.update_info.state
        if st == "available":
            self.update_info.state = "downloading"
            self.update_btn.setText("Downloading 0%")
            self.update_btn.setEnabled(False)
            self._update_dl_worker = UpdateDownloadWorker(self.update_info)
            self._update_dl_worker.progress.connect(lambda p: self.update_btn.setText(f"Downloading {p}%"))
            self._update_dl_worker.completed.connect(self._on_update_downloaded)
            self._update_dl_worker.failed.connect(self._on_update_download_failed)
            self._update_dl_worker.start()
        elif st == "ready" and self.update_info.downloaded_path:
            apply_update_and_restart(self.update_info.downloaded_path)
            self.close()
        else:
            self._check_updates(silent=False)

    def _check_updates(self, silent: bool = False) -> None:
        if self._update_check_worker and self._update_check_worker.isRunning():
            return
        if not silent:
            self.update_btn.setText("Checking…")
            self.update_btn.setEnabled(False)
        self._update_check_worker = UpdateCheckWorker()
        self._update_check_worker.result.connect(lambda info: self._on_update_checked(info, silent))
        self._update_check_worker.start()

    def _on_update_checked(self, info: UpdateInfo, silent: bool) -> None:
        self.update_info = info
        self.update_btn.setEnabled(True)
        if info.state == "available":
            self.update_btn.setText(f"Update v{info.version}")
            self.update_btn.setObjectName("primaryBtn")
            self.update_btn.style().unpolish(self.update_btn)
            self.update_btn.style().polish(self.update_btn)
        else:
            self.update_btn.setText("Check Updates")
            self.update_btn.setObjectName("secondaryBtn")
            self.update_btn.style().unpolish(self.update_btn)
            self.update_btn.style().polish(self.update_btn)
            if not silent and info.message:
                QMessageBox.information(self, APP_NAME, info.message)

    def _on_update_downloaded(self, path: str) -> None:
        self.update_info.state = "ready"
        self.update_info.downloaded_path = path
        self.update_btn.setEnabled(True)
        self.update_btn.setText("Restart to Update")
        self.update_btn.setObjectName("updateReadyBtn")
        self.update_btn.style().unpolish(self.update_btn)
        self.update_btn.style().polish(self.update_btn)
        QMessageBox.information(
            self,
            APP_NAME,
            f"CrispPress v{self.update_info.version} is downloaded.\nClick 'Restart to Update' in the top bar to apply.",
        )

    def _on_update_download_failed(self, err: str) -> None:
        self.update_info.state = "idle"
        self.update_btn.setEnabled(True)
        self.update_btn.setText("Check Updates")
        QMessageBox.warning(self, APP_NAME, f"Update download failed: {err}")

    def closeEvent(self, event) -> None:  # type: ignore[override]
        if self._compress_worker and self._compress_worker.isRunning():
            self._compress_worker.cancel()
            self._compress_worker.wait(2000)
        super().closeEvent(event)
