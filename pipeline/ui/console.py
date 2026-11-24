import os
import sys
from rich.console import Console
from rich.progress import (
    Progress,
    ProgressColumn,
    SpinnerColumn,
    TextColumn,
)
from rich.text import Text
from .theme import UIConfig, cyber_theme

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
if hasattr(sys.stderr, "reconfigure"):
    try:
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

# Singleton Console instance with the 3DNS Cyberpunk theme
console = Console(theme=cyber_theme, style="text")


def clear_screen():
    """Clear the terminal screen."""
    os.system("cls" if os.name == "nt" else "clear")


def print_header(title: str, width: int = 60) -> None:
    """Print a structural header line."""
    console.print(f"[grid]= \\[[/grid][primary] {title} [/primary][grid]] =[/grid]")
    print_divider(width)


def print_divider(width: int = 60) -> None:
    """Print a subtle gray divider line."""
    console.print(f"[spacer]{UIConfig.BORDER_H * width}[/spacer]")


def print_step(message: str) -> None:
    """Print a standard successful step (Happy Path)."""
    console.print(f"{UIConfig.PREFIX_HAPPY} {message}")


def print_info(message: str, metric: str = None) -> None:
    """Print an informational message, highlighting an optional metric in cyan."""
    if metric is not None:
        console.print(f"{UIConfig.PREFIX_INFO} {message} [info]{metric}[/info]")
    else:
        console.print(f"{UIConfig.PREFIX_INFO} {message}")


def print_warning(message: str) -> None:
    """Print a warning message."""
    console.print(f"{UIConfig.PREFIX_WARN} {message}")


def print_fatal(message: str, details: str = None) -> None:
    """Print an unrecoverable fatal error."""
    console.print()
    console.print(f"{UIConfig.PREFIX_FATAL} {message}")
    if details:
        console.print(f"            [fatal]{details}[/fatal]")
    console.print()


def print_summary(title: str, data: dict, width: int = 60) -> None:
    """Print a structural key/value summary grid."""
    print_header(title, width)
    for key, value in data.items():
        row = f"[grid]{UIConfig.BORDER_V}[/grid] {key:<20} [grid]{UIConfig.BORDER_V}[/grid] [info]{value}[/info]"
        console.print(row)
    console.print(f"[grid]{UIConfig.DIVIDER * width}[/grid]")


class CyberBarColumn(ProgressColumn):
    """A custom digital progress bar using directional blocks."""

    def __init__(self, width: int = 40):
        self.width = width
        super().__init__()

    def render(self, task) -> Text:
        bar_text = Text()
        bar_text.append("[", style="grid")

        if task.total is None:
            time_val = task.get_time() or 0
            speed = 20
            pulse_width = 4
            cycle_len = self.width + pulse_width
            pos = int(time_val * speed) % cycle_len - pulse_width
            for i in range(self.width):
                if pos <= i < pos + pulse_width:
                    bar_text.append(UIConfig.BAR_COMPLETE_CHAR, style="primary")
                else:
                    bar_text.append(UIConfig.BAR_INCOMPLETE_CHAR, style=UIConfig.BAR_INCOMPLETE_STYLE)
        else:
            completed_percent = min(1.0, max(0.0, task.completed / task.total))
            completed_len = int(self.width * completed_percent)
            incomplete_len = self.width - completed_len
            if completed_len > 0:
                bar_text.append(UIConfig.BAR_COMPLETE_CHAR * completed_len, style=UIConfig.BAR_COMPLETE_STYLE)
            if incomplete_len > 0:
                bar_text.append(UIConfig.BAR_INCOMPLETE_CHAR * incomplete_len, style=UIConfig.BAR_INCOMPLETE_STYLE)

        bar_text.append("]", style="grid")
        return bar_text


class CyberPercentageColumn(ProgressColumn):
    """Hide percentage when total is unknown."""

    def render(self, task) -> Text:
        if task.total is None:
            return Text("    ")
        percentage = min(100.0, max(0.0, (task.completed / task.total) * 100))
        return Text(f"{percentage:>3.0f}%", style="info")


class CyberTimeColumn(ProgressColumn):
    """Elapsed time column formatted as MM:SS."""

    def render(self, task) -> Text:
        elapsed = task.finished_time if task.finished else task.elapsed
        if elapsed is None:
            return Text("00:00", style="progress.elapsed")
        minutes, seconds = divmod(int(elapsed), 60)
        return Text(f"{minutes:02d}:{seconds:02d}", style="progress.elapsed")


def get_progress() -> Progress:
    """Return a pre-configured Progress bar with the Cyberpunk theme."""
    return Progress(
        SpinnerColumn(UIConfig.SPINNER_TYPE, style=UIConfig.SPINNER_STYLE),
        CyberTimeColumn(),
        TextColumn("[text]{task.description}[/text]"),
        CyberPercentageColumn(),
        CyberBarColumn(width=20),
        console=console,
        expand=False,
    )


def get_status(message: str):
    """Return a spinner status context manager."""
    return console.status(
        f"[text]{message}[/text]",
        spinner=UIConfig.SPINNER_TYPE,
        spinner_style=UIConfig.SPINNER_STYLE,
    )
