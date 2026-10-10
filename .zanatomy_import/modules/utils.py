import re

def sanitize_filename(name):
    """
    Converts a human-readable system name into a machine-readable filename.
    Replaces '&' with 'and', converts to lowercase, and replaces non-alphanumerics with underscores.
    """
    clean_name = name.replace("&", "and")
    return re.sub(r'[^a-z0-9]+', '_', clean_name.lower()).strip('_')
