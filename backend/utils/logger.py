"""Logging configuration."""

import logging
import sys
from pathlib import Path

LOG_DIR = Path.home() / ".localslm" / "logs"
LOG_DIR.mkdir(parents=True, exist_ok=True)


def setup_logger(name: str) -> logging.Logger:
    logger = logging.getLogger(name)
    if not logger.handlers:
        logger.setLevel(logging.INFO)
        
        formatter = logging.Formatter(
            "%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
            datefmt="%Y-%m-%d %H:%M:%S",
        )
        
        # Console
        ch = logging.StreamHandler(sys.stdout)
        ch.setFormatter(formatter)
        logger.addHandler(ch)
        
        # File
        fh = logging.FileHandler(LOG_DIR / "localslm.log", encoding='utf-8')
        fh.setFormatter(formatter)
        logger.addHandler(fh)
    
    return logger
