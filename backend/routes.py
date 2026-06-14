from flask import Blueprint, jsonify, request, session

from models import get_db_connection, row_to_dict


api = Blueprint("api", __name__)


def current_user():
    user = session.get("user")
    return user if user else None


def require_login():
    user = current_user()
    if not user:
        return None, (jsonify({"error": "Login required"}), 401)
    return user, None


def require_roles(*roles):
    user, error = require_login()
    if error:
        return None, error
    if user["role"] not in roles:
        return None, (jsonify({"error": "Access denied"}), 403)
    return user, None


@api.post("/login")
def login():
    data = request.get_json(silent=True) or request.form
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    conn = get_db_connection()
    user = conn.execute(
        """
        SELECT id, name, email, role FROM users
        WHERE LOWER(email) = ? AND password = ?
        """,
        (email, password),
    ).fetchone()
    conn.close()

    if not user:
        return jsonify({"error": "Invalid email or password"}), 401

    session["user"] = row_to_dict(user)
    return jsonify({"user": session["user"]})


@api.post("/logout")
def logout():
    session.clear()
    return jsonify({"message": "Logged out"})


@api.get("/me")
def me():
    user, error = require_login()
    if error:
        return error
    return jsonify({"user": user})


@api.get("/tickets")
def list_tickets():
    user, error = require_login()
    if error:
        return error

    conn = get_db_connection()
    if user["role"] == "user":
        tickets = conn.execute(
            """
            SELECT tickets.*, users.name AS creator_name
            FROM tickets
            JOIN users ON users.id = tickets.created_by
            WHERE created_by = ?
            ORDER BY datetime(created_at) DESC
            """,
            (user["id"],),
        ).fetchall()
    else:
        tickets = conn.execute(
            """
            SELECT tickets.*, users.name AS creator_name
            FROM tickets
            JOIN users ON users.id = tickets.created_by
            ORDER BY datetime(created_at) DESC
            """
        ).fetchall()
    conn.close()

    return jsonify({"tickets": [row_to_dict(ticket) for ticket in tickets]})


@api.get("/tickets/<int:ticket_id>")
def get_ticket(ticket_id):
    user, error = require_login()
    if error:
        return error

    conn = get_db_connection()
    ticket = conn.execute(
        """
        SELECT tickets.*, users.name AS creator_name, users.email AS creator_email
        FROM tickets
        JOIN users ON users.id = tickets.created_by
        WHERE tickets.id = ?
        """,
        (ticket_id,),
    ).fetchone()
    conn.close()

    if not ticket:
        return jsonify({"error": "Ticket not found"}), 404
    if user["role"] == "user" and ticket["created_by"] != user["id"]:
        return jsonify({"error": "Access denied"}), 403

    return jsonify({"ticket": row_to_dict(ticket)})


@api.post("/tickets")
def create_ticket():
    user, error = require_roles("user")
    if error:
        return error

    data = request.get_json(silent=True) or request.form
    title = (data.get("title") or "").strip()
    description = (data.get("description") or "").strip()

    if not title or not description:
        return jsonify({"error": "Title and description are required"}), 400

    conn = get_db_connection()
    cursor = conn.execute(
        """
        INSERT INTO tickets (title, description, created_by)
        VALUES (?, ?, ?)
        """,
        (title, description, user["id"]),
    )
    conn.commit()
    ticket = conn.execute(
        "SELECT * FROM tickets WHERE id = ?",
        (cursor.lastrowid,),
    ).fetchone()
    conn.close()

    return jsonify({"ticket": row_to_dict(ticket)}), 201


@api.put("/tickets/<int:ticket_id>")
def update_ticket(ticket_id):
    _, error = require_roles("support")
    if error:
        return error

    data = request.get_json(silent=True) or {}
    status = data.get("status")
    valid_statuses = {"Open", "In Progress", "Closed"}
    if status not in valid_statuses:
        return jsonify({"error": "Invalid status"}), 400

    conn = get_db_connection()
    ticket = conn.execute("SELECT id FROM tickets WHERE id = ?", (ticket_id,)).fetchone()
    if not ticket:
        conn.close()
        return jsonify({"error": "Ticket not found"}), 404

    conn.execute(
        "UPDATE tickets SET status = ? WHERE id = ?",
        (status, ticket_id),
    )
    conn.commit()
    updated = conn.execute(
        """
        SELECT tickets.*, users.name AS creator_name
        FROM tickets
        JOIN users ON users.id = tickets.created_by
        WHERE tickets.id = ?
        """,
        (ticket_id,),
    ).fetchone()
    conn.close()

    return jsonify({"ticket": row_to_dict(updated)})


@api.get("/stats")
def stats():
    _, error = require_roles("manager")
    if error:
        return error

    conn = get_db_connection()
    total = conn.execute("SELECT COUNT(*) AS count FROM tickets").fetchone()["count"]
    rows = conn.execute(
        """
        SELECT status, COUNT(*) AS count
        FROM tickets
        GROUP BY status
        """
    ).fetchall()
    conn.close()

    counts = {"Open": 0, "In Progress": 0, "Closed": 0}
    for row in rows:
        counts[row["status"]] = row["count"]

    return jsonify(
        {
            "total": total,
            "open": counts["Open"],
            "in_progress": counts["In Progress"],
            "closed": counts["Closed"],
        }
    )
