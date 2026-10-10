from rich.console import Console
from rich.progress import (
    Progress,
    ProgressColumn,
    TextColumn,
    TaskProgressColumn,
    TimeElapsedColumn
)
from rich.text import Text
from .theme import cyber_theme, UIConfig

# Create a singleton Console instance with our Cyberpunk theme
# We set style="text" so all default printing uses the Happy Path color (gold3)
console = Console(theme=cyber_theme, style="text")

def print_header(title: str, width: int = 60) -> None:
    """Prints a structural header line."""
    console.print(f"[grid]= \\[[/grid][primary] {title} [/primary][grid]] =[/grid]")
    print_divider(width)

def print_divider(width: int = 60) -> None:
    """Prints a subtle gray line to separate text and give it breathing room."""
    console.print(f"[spacer]{UIConfig.BORDER_H * width}[/spacer]")

def print_step(message: str) -> None:
    """Prints a standard successful step (Happy Path)."""
    console.print(f"{UIConfig.PREFIX_HAPPY} {message}")
    print_divider()

def print_info(message: str, metric: str = None) -> None:
    """Prints an informational message. Highlights the metric in Cyan if provided."""
    if metric:
        console.print(f"{UIConfig.PREFIX_INFO} {message} [info]{metric}[/info]")
    else:
        console.print(f"{UIConfig.PREFIX_INFO} {message}")
    print_divider()

def print_warning(message: str) -> None:
    """Prints a warning/mutation message."""
    console.print(f"{UIConfig.PREFIX_WARN} {message}")
    print_divider()

def print_fatal(message: str, details: str = None) -> None:
    """Prints an unrecoverable fatal error, padded with empty lines."""
    console.print()  # Visual padding
    console.print(f"{UIConfig.PREFIX_FATAL} {message}")
    if details:
        # Indent details to align with the message
        console.print(f"            [fatal]{details}[/fatal]")
    console.print()  # Visual padding

def print_summary(title: str, data: dict, width: int = 60) -> None:
    """Prints a structural summary grid."""
    print_header(title, width)
    
    for key, value in data.items():
        # Using grid color for the divider and borders, info color for the values
        row = f"[grid]│[/grid] {key:<20} [grid]│[/grid] [info]{value}[/info]"
        console.print(row)
        
    console.print(f"[grid]{UIConfig.DIVIDER * width}[/grid]")

class CyberBarColumn(ProgressColumn):
    """A custom digital progress bar that uses dots and blocks."""
    def __init__(self, width: int = 40):
        self.width = width
        super().__init__()

    def render(self, task) -> Text:
        bar_text = Text()
        # Left bracket (using grid structural color)
        bar_text.append("[", style="grid")

        # Indeterminate state (pulse)
        if task.total is None:
            time_val = task.get_time()
            if time_val is None:
                time_val = 0
            
            # Forward sweep only (scan line effect)
            speed = 20 # characters per second
            pulse_width = 4
            cycle_len = self.width + pulse_width
            pos = int(time_val * speed) % cycle_len - pulse_width
            
            for i in range(self.width):
                if pos <= i < pos + pulse_width:
                    # 4 characters wide yellow sweep
                    bar_text.append(UIConfig.BAR_COMPLETE_CHAR, style="primary")
                else:
                    bar_text.append(UIConfig.BAR_INCOMPLETE_CHAR, style=UIConfig.BAR_INCOMPLETE_STYLE)
                    
        # Determinate state
        else:
            completed_percent = min(1.0, max(0.0, (task.completed / task.total)))
            completed_len = int(self.width * completed_percent)
            incomplete_len = self.width - completed_len
            
            if completed_len > 0:
                bar_text.append(UIConfig.BAR_COMPLETE_CHAR * completed_len, style=UIConfig.BAR_COMPLETE_STYLE)
            if incomplete_len > 0:
                bar_text.append(UIConfig.BAR_INCOMPLETE_CHAR * incomplete_len, style=UIConfig.BAR_INCOMPLETE_STYLE)
        
        # Right bracket
        bar_text.append("]", style="grid")
        return bar_text

def get_progress() -> Progress:
    """Returns a pre-configured Progress instance for transient tasks."""
    return Progress(
        TextColumn("[text]{task.description}[/text]"),
        CyberBarColumn(width=20),
        TaskProgressColumn(text_format="[info]{task.percentage:>3.0f}%[/info]"),
        TimeElapsedColumn(),
        console=console,
        expand=True
    )

def get_status(message: str):
    """Returns a simple spinner status for indeterminate tasks."""
    return console.status(
        f"[text]{message}[/text]",
        spinner=UIConfig.SPINNER_TYPE,
        spinner_style=UIConfig.SPINNER_STYLE
    )
