from __future__ import annotations

from PySide6.QtWidgets import (
    QComboBox,
    QDialog,
    QFormLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QSpinBox,
    QVBoxLayout,
)

from .format_utils import strip_extension
from .models import EncodingSettings, VideoItem
from .presets import AUDIO_BITRATES, FPS_OPTIONS, RESOLUTION_OPTIONS


class EditOutputDialog(QDialog):
    """Rename output file or optionally override quality for a single queued video."""

    def __init__(
        self,
        parent,
        item: VideoItem,
        master: EncodingSettings,
        master_locked: bool,
    ) -> None:
        super().__init__(parent)
        self.setWindowTitle("Edit Output Settings")
        self.setMinimumWidth(420)
        self.reset_requested = False

        eff = item.effective_settings(master, master_locked)
        ext = "mkv" if eff.container == "mkv" else "mp4"
        orig_base = strip_extension(item.name)

        layout = QVBoxLayout(self)
        layout.setContentsMargins(20, 18, 20, 18)
        layout.setSpacing(12)

        title = QLabel(f"Output settings for {item.name}")
        title.setStyleSheet("font-size: 13.5px; font-weight: 700; color: #f1f3f5;")
        title.setWordWrap(True)
        layout.addWidget(title)

        form = QFormLayout()
        form.setSpacing(10)

        name_row = QHBoxLayout()
        self.name_edit = QLineEdit(item.custom_output_name or orig_base)
        ext_lbl = QLabel(f".{ext}")
        ext_lbl.setStyleSheet("color: #8b94a3; font-family: Consolas, monospace;")
        name_row.addWidget(self.name_edit, 1)
        name_row.addWidget(ext_lbl)
        form.addRow("Output Name", name_row)

        hint = QLabel(f"Default keeps your original name: {orig_base}.{ext}")
        hint.setStyleSheet("color: #6e7785; font-size: 11.5px;")
        layout.addLayout(form)
        layout.addWidget(hint)

        div = QLabel("Optional quality override (for this video only)")
        div.setStyleSheet("color: #a0a8b4; font-size: 12px; margin-top: 6px; font-weight: 600;")
        layout.addWidget(div)

        if master_locked:
            warn = QLabel("Changing quality below unlocks Master Profile Lock for this file.")
            warn.setStyleSheet("color: #e59a38; font-size: 11.5px;")
            warn.setWordWrap(True)
            layout.addWidget(warn)

        q_form = QFormLayout()
        q_form.setSpacing(10)

        self.rf_spin = QSpinBox()
        self.rf_spin.setRange(14, 36)
        self.rf_spin.setValue(int(eff.rf))
        q_form.addRow("Quality (RF)", self.rf_spin)

        self.res_combo = QComboBox()
        for rid, rlabel, _, _ in RESOLUTION_OPTIONS:
            self.res_combo.addItem(rlabel, rid)
        self.res_combo.setCurrentIndex(max(0, self.res_combo.findData(eff.resolution)))
        q_form.addRow("Max Resolution", self.res_combo)

        self.fps_combo = QComboBox()
        for fid, flabel, _, _ in FPS_OPTIONS:
            self.fps_combo.addItem(flabel, fid)
        self.fps_combo.setCurrentIndex(max(0, self.fps_combo.findData(eff.fps)))
        q_form.addRow("Frame Rate", self.fps_combo)

        self.audio_combo = QComboBox()
        for br in AUDIO_BITRATES:
            self.audio_combo.addItem(f"{br} kbps", br)
        self.audio_combo.setCurrentIndex(max(0, self.audio_combo.findData(int(eff.audio_bitrate))))
        q_form.addRow("Audio Bitrate", self.audio_combo)

        layout.addLayout(q_form)

        btn_row = QHBoxLayout()
        btn_row.addStretch()
        if item.override:
            reset_btn = QPushButton("Reset to Master")
            reset_btn.setObjectName("ghostBtn")
            reset_btn.clicked.connect(self._on_reset)
            btn_row.addWidget(reset_btn)

        cancel_btn = QPushButton("Cancel")
        cancel_btn.setObjectName("secondaryBtn")
        cancel_btn.clicked.connect(self.reject)
        save_btn = QPushButton("Save")
        save_btn.setObjectName("primaryBtn")
        save_btn.clicked.connect(self.accept)

        btn_row.addWidget(cancel_btn)
        btn_row.addWidget(save_btn)
        layout.addLayout(btn_row)

    def _on_reset(self) -> None:
        self.reset_requested = True
        self.accept()

    def values(self) -> dict[str, object]:
        return {
            "custom_name": self.name_edit.text().strip(),
            "rf": int(self.rf_spin.value()),
            "resolution": str(self.res_combo.currentData()),
            "fps": str(self.fps_combo.currentData()),
            "audio_bitrate": int(self.audio_combo.currentData()),
        }
