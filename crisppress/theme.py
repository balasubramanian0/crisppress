"""CrispPress precision dark studio Qt stylesheet."""

APP_QSS = """
QMainWindow, QWidget {
    background-color: #0f1114;
    color: #f1f3f5;
    font-family: "Segoe UI", "Inter", system-ui, sans-serif;
    font-size: 13px;
}

QScrollArea, QScrollArea > QWidget > QWidget {
    background: transparent;
    border: none;
}

QScrollBar:vertical {
    background: transparent;
    width: 8px;
    margin: 2px;
}
QScrollBar::handle:vertical {
    background: #343b47;
    border-radius: 4px;
    min-height: 28px;
}
QScrollBar::handle:vertical:hover {
    background: #485263;
}
QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {
    height: 0px;
}

/* Header */
#topbar {
    background-color: #13161b;
    border-bottom: 1px solid #272c35;
}
#brandName {
    font-size: 15px;
    font-weight: 700;
    color: #f1f3f5;
}
#brandTag {
    font-size: 11px;
    color: #6e7785;
}
#hwBadge {
    background-color: rgba(52, 179, 126, 0.14);
    color: #34b37e;
    border: 1px solid rgba(52, 179, 126, 0.32);
    border-radius: 12px;
    padding: 4px 10px;
    font-size: 11px;
    font-weight: 600;
    font-family: "Cascadia Mono", "Consolas", monospace;
}
#versionBadge {
    background-color: #16191e;
    color: #8b94a3;
    border: 1px solid #272c35;
    border-radius: 12px;
    padding: 4px 10px;
    font-size: 11px;
}

/* Hero */
#heroTitle {
    font-size: 22px;
    font-weight: 700;
    color: #f1f3f5;
}
#heroSub {
    font-size: 13px;
    color: #a0a8b4;
}

/* Cards & Panels */
#dropzone {
    background-color: #15181d;
    border: 1.5px dashed #3a4250;
    border-radius: 14px;
}
#dropzone:hover {
    border-color: #e59a38;
    background-color: #1b1814;
}
#lockBar {
    background-color: #16191e;
    border: 1px solid #272c35;
    border-radius: 12px;
}
#lockBar[locked="true"] {
    border-color: rgba(229, 154, 56, 0.42);
    background-color: #1b1915;
}
#lockTag {
    background-color: rgba(229, 154, 56, 0.15);
    color: #e59a38;
    border-radius: 5px;
    padding: 2px 7px;
    font-size: 11px;
    font-weight: 600;
}
#kpiCard {
    background-color: #16191e;
    border: 1px solid #272c35;
    border-radius: 12px;
}
#kpiLabel {
    color: #6e7785;
    font-size: 10.5px;
    font-weight: 600;
}
#kpiValue {
    color: #f1f3f5;
    font-size: 17px;
    font-weight: 700;
    font-family: "Cascadia Mono", "Consolas", monospace;
}
#kpiValueAmber {
    color: #e59a38;
    font-size: 17px;
    font-weight: 700;
    font-family: "Cascadia Mono", "Consolas", monospace;
}
#kpiValueGreen {
    color: #34b37e;
    font-size: 17px;
    font-weight: 700;
    font-family: "Cascadia Mono", "Consolas", monospace;
}

#queuePanel, #inspectorPanel {
    background-color: #16191e;
    border: 1px solid #272c35;
    border-radius: 14px;
}
#panelHeader {
    border-bottom: 1px solid #272c35;
    background: transparent;
}
#sectionLabel {
    font-size: 10.5px;
    font-weight: 700;
    color: #6e7785;
    letter-spacing: 0.6px;
}
#queueRow {
    background-color: #13161b;
    border: 1px solid #242933;
    border-radius: 10px;
}
#queueRow:hover {
    border-color: #343c4a;
}
#resBadge {
    background-color: #1d2128;
    border: 1px solid #2a303b;
    border-radius: 7px;
    color: #8f98a6;
    font-size: 11px;
    font-weight: 600;
    font-family: "Cascadia Mono", "Consolas", monospace;
}
#saveChip {
    background-color: rgba(52, 179, 126, 0.14);
    color: #34b37e;
    border-radius: 5px;
    padding: 2px 6px;
    font-size: 11px;
    font-weight: 600;
    font-family: "Cascadia Mono", "Consolas", monospace;
}
#tagChip {
    background-color: #1d2128;
    border: 1px solid #2a303b;
    color: #a0a8b4;
    border-radius: 5px;
    padding: 2px 7px;
    font-size: 10.5px;
    font-weight: 600;
}
#tagChipAmber {
    background-color: rgba(229, 154, 56, 0.16);
    border: 1px solid rgba(229, 154, 56, 0.36);
    color: #e59a38;
    border-radius: 5px;
    padding: 2px 7px;
    font-size: 10.5px;
    font-weight: 600;
}
#statusQueued {
    background-color: #1d2128;
    color: #a0a8b4;
    border-radius: 5px;
    padding: 2px 8px;
    font-size: 11px;
    font-weight: 600;
}
#statusEncoding {
    background-color: rgba(77, 158, 240, 0.16);
    color: #4d9ef0;
    border-radius: 5px;
    padding: 2px 8px;
    font-size: 11px;
    font-weight: 600;
}
#statusDone {
    background-color: rgba(52, 179, 126, 0.16);
    color: #34b37e;
    border-radius: 5px;
    padding: 2px 8px;
    font-size: 11px;
    font-weight: 600;
}
#statusError {
    background-color: rgba(226, 92, 92, 0.16);
    color: #f28d8d;
    border-radius: 5px;
    padding: 2px 8px;
    font-size: 11px;
    font-weight: 600;
}

/* Preset buttons */
QPushButton#presetCard {
    text-align: left;
    background-color: #111418;
    border: 1px solid #272c35;
    border-radius: 9px;
    padding: 9px 11px;
    color: #f1f3f5;
}
QPushButton#presetCard:hover {
    background-color: #1d2128;
    border-color: #343b47;
}
QPushButton#presetCard[active="true"] {
    background-color: rgba(229, 154, 56, 0.13);
    border-color: #e59a38;
}

/* Buttons */
QPushButton#primaryBtn {
    background-color: #e59a38;
    color: #14110c;
    border: none;
    border-radius: 8px;
    padding: 8px 16px;
    font-weight: 700;
    font-size: 13px;
}
QPushButton#primaryBtn:hover {
    background-color: #f0ad52;
}
QPushButton#primaryBtn:disabled {
    background-color: #4f3d23;
    color: #9e8a6c;
}

QPushButton#secondaryBtn {
    background-color: #1d2128;
    color: #f1f3f5;
    border: 1px solid #343b47;
    border-radius: 8px;
    padding: 7px 13px;
    font-weight: 600;
    font-size: 12.5px;
}
QPushButton#secondaryBtn:hover {
    background-color: #262b34;
}

QPushButton#ghostBtn {
    background-color: transparent;
    color: #a0a8b4;
    border: 1px solid #272c35;
    border-radius: 7px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 600;
}
QPushButton#ghostBtn:hover {
    color: #f1f3f5;
    background-color: #1d2128;
}

QPushButton#dangerBtn {
    background-color: rgba(226, 92, 92, 0.16);
    color: #f28d8d;
    border: 1px solid rgba(226, 92, 92, 0.36);
    border-radius: 8px;
    padding: 8px 16px;
    font-weight: 700;
    font-size: 13px;
}
QPushButton#dangerBtn:hover {
    background-color: rgba(226, 92, 92, 0.25);
}

QPushButton#updateReadyBtn {
    background-color: #34b37e;
    color: #0b1912;
    border: none;
    border-radius: 8px;
    padding: 6px 12px;
    font-weight: 700;
    font-size: 12px;
}

QPushButton#iconBtn {
    background-color: #1d2128;
    color: #a0a8b4;
    border: 1px solid #272c35;
    border-radius: 7px;
    padding: 5px 8px;
    font-size: 11.5px;
    font-weight: 600;
}
QPushButton#iconBtn:hover {
    color: #f1f3f5;
    background-color: #262c36;
}
QPushButton#iconBtnDanger {
    background-color: #1d2128;
    color: #a0a8b4;
    border: 1px solid #272c35;
    border-radius: 7px;
    padding: 5px 8px;
    font-size: 11.5px;
    font-weight: 600;
}
QPushButton#iconBtnDanger:hover {
    color: #f28d8d;
    border-color: rgba(226, 92, 92, 0.4);
}

/* Segmented toggle */
QPushButton#segBtn {
    background-color: #111418;
    color: #a0a8b4;
    border: 1px solid #272c35;
    border-radius: 7px;
    padding: 6px 10px;
    font-weight: 600;
    font-size: 12px;
}
QPushButton#segBtn[active="true"] {
    background-color: #222731;
    color: #f1f3f5;
    border-color: #3a4250;
}

/* Inputs */
QLineEdit, QComboBox, QSpinBox {
    background-color: #111418;
    color: #f1f3f5;
    border: 1px solid #272c35;
    border-radius: 7px;
    padding: 6px 9px;
    font-size: 12.5px;
}
QLineEdit:focus, QComboBox:focus, QSpinBox:focus {
    border-color: #e59a38;
}
QComboBox::drop-down {
    border: none;
    width: 22px;
}
QComboBox QAbstractItemView {
    background-color: #181b21;
    color: #f1f3f5;
    border: 1px solid #343b47;
    selection-background-color: #2b2419;
    selection-color: #e59a38;
}

/* Checkbox */
QCheckBox {
    color: #c8cfd9;
    spacing: 8px;
    font-size: 12.5px;
}
QCheckBox::indicator {
    width: 17px;
    height: 17px;
    border-radius: 5px;
    border: 1px solid #3a4250;
    background-color: #111418;
}
QCheckBox::indicator:checked {
    background-color: #e59a38;
    border-color: #e59a38;
}

/* RF Slider */
QSlider::groove:horizontal {
    height: 6px;
    background: #272c35;
    border-radius: 3px;
}
QSlider::sub-page:horizontal {
    background: #e59a38;
    border-radius: 3px;
}
QSlider::handle:horizontal {
    background: #f5f7fa;
    border: 2px solid #14171c;
    width: 16px;
    height: 16px;
    margin: -6px 0;
    border-radius: 9px;
}

/* Progress Bar */
QProgressBar {
    background-color: #0e1013;
    border: none;
    border-radius: 3px;
    height: 6px;
}
QProgressBar::chunk {
    background-color: #e59a38;
    border-radius: 3px;
}
QProgressBar[done="true"]::chunk {
    background-color: #34b37e;
}

/* Bottom Dock */
#actionDock {
    background-color: #13161b;
    border-top: 1px solid #343b47;
}
#rfNumber {
    font-family: "Cascadia Mono", "Consolas", monospace;
    font-size: 18px;
    font-weight: 700;
    color: #e59a38;
}
#statusBanner {
    font-size: 12px;
    color: #a0a8b4;
}
QDialog {
    background-color: #16191e;
}
"""
