from rich.theme import Theme

# 1. Primary: Yellow (bold headings and warnings)
# 2. Secondary: Cyan (data, information, notifications)
# 3. Happy: Gentle amber / orange-yellow (standard execution)
# 4. Fatal: Red
# 5. Structural: Happy path amber (dividers, table borders)
# 6. Spacer: Gray (inactive tracks, small prefix marks)

cyber_theme = Theme({
    "grid": "gold3",                 # 5. Structural elements
    "text": "gold3",                 # 3. Happy Path
    "primary": "bold bright_yellow", # 1. Headings & Warnings
    "info": "#00FFFF",               # 2. Secondary / Data
    "fatal": "bold bright_red",      # 4. Fatal Errors
    "spacer": "bright_black"         # 6. Spacers
})

class UIConfig:
    # Prefixes
    PREFIX_HAPPY = "[spacer][+][/spacer]"
    PREFIX_INFO = "[info]\\[i][/info]"
    PREFIX_WARN = "[primary][ ⚠ WARNING ][/primary]"
    PREFIX_FATAL = "[fatal][ ✖ FATAL ][/fatal]"
    
    # Structural elements
    DIVIDER = "═"
    BORDER_V = "│"
    BORDER_H = "─"
    
    # Transients (Progress & Spinners)
    BAR_COMPLETE_CHAR = ">"
    BAR_INCOMPLETE_CHAR = " "
    BAR_COMPLETE_STYLE = "primary"
    BAR_INCOMPLETE_STYLE = "spacer"
    SPINNER_STYLE = "primary"
    SPINNER_TYPE = "dots"
