import sqlite3
import os
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent.parent
DATABASE_PATH = Path(
    os.environ.get("HELPDESK_DB_PATH", BASE_DIR / "database" / "helpdesk.db")
)
SCHEMA_PATH = BASE_DIR / "database" / "schema.sql"


def get_db_connection():
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db_connection()
    conn.executescript(SCHEMA_PATH.read_text())
    seed_users(conn)
    conn.commit()
    conn.close()


def seed_users(conn):
    users = [
        ("Employee User", "user@helpdesk.test", "password", "user"),
        ("Support Staff", "support@helpdesk.test", "password", "support"),
        ("HelpDesk Manager", "manager@helpdesk.test", "password", "manager"),
    ]

    for name, email, password, role in users:
        conn.execute(
            """
            INSERT OR IGNORE INTO users (name, email, password, role)
            VALUES (?, ?, ?, ?)
            """,
            (name, email, password, role),
        )


def row_to_dict(row):
    return dict(row) if row else None
