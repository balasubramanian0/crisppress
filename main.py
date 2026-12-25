from __future__ import annotations

import sys

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QApplication

from crisppress import APP_NAME
from crisppress.theme import APP_QSS
from crisppress.window import CrispPressWindow


def main() -> int:
    QApplication.setHighDpiScaleFactorRoundingPolicy(
        Qt.HighDpiScaleFactorRoundingPolicy.PassThrough
    )
    app = QApplication(sys.argv)
    app.setApplicationName(APP_NAME)
    app.setStyle("Fusion")
    app.setStyleSheet(APP_QSS)

    window = CrispPressWindow()
    window.show()
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
