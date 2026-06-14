const statusClasses = {
    Open: "text-bg-primary",
    "In Progress": "text-bg-warning",
    Closed: "text-bg-success",
};

function $(selector) {
    return document.querySelector(selector);
}

async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {}),
        },
        ...options,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || "Request failed");
    }
    return data;
}

function setAlert(message, type = "danger") {
    const alert = $("#alert");
    if (!alert) return;
    alert.className = `alert alert-${type}`;
    alert.textContent = message;
    alert.hidden = false;
}

function clearAlert() {
    const alert = $("#alert");
    if (!alert) return;
    alert.hidden = true;
    alert.textContent = "";
}

function formatTicketNumber(id) {
    return `TCK-${String(id).padStart(4, "0")}`;
}

function statusBadge(status) {
    return `<span class="badge status-badge ${statusClasses[status] || "text-bg-secondary"}">${status}</span>`;
}

function formatDate(value) {
    return new Date(`${value}Z`).toLocaleString([], {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
    });
}

function requireRole(expectedRole) {
    return apiRequest("/me")
        .then(({ user }) => {
            if (user.role !== expectedRole) {
                window.location.href = dashboardForRole(user.role);
                return null;
            }
            const name = $("#currentUserName");
            if (name) name.textContent = user.name;
            return user;
        })
        .catch(() => {
            window.location.href = "/";
        });
}

function dashboardForRole(role) {
    const dashboards = {
        user: "/user-dashboard.html",
        support: "/support-dashboard.html",
        manager: "/manager-dashboard.html",
    };
    return dashboards[role] || "/";
}

async function logout() {
    await apiRequest("/logout", { method: "POST" });
    window.location.href = "/";
}

function wireLogout() {
    const button = $("#logoutButton");
    if (button) button.addEventListener("click", logout);
}

function initLoginPage() {
    const form = $("#loginForm");
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        clearAlert();

        const payload = {
            email: $("#email").value,
            password: $("#password").value,
        };

        try {
            const { user } = await apiRequest("/login", {
                method: "POST",
                body: JSON.stringify(payload),
            });
            window.location.href = dashboardForRole(user.role);
        } catch (error) {
            setAlert(error.message);
        }
    });
}

async function loadUserTickets() {
    const body = $("#ticketsBody");
    const { tickets } = await apiRequest("/tickets");
    body.innerHTML = tickets.length
        ? tickets
              .map(
                  (ticket) => `
                <tr>
                    <td>${formatTicketNumber(ticket.id)}</td>
                    <td>${ticket.title}</td>
                    <td>${statusBadge(ticket.status)}</td>
                    <td>${formatDate(ticket.created_at)}</td>
                </tr>
            `
              )
              .join("")
        : `<tr><td colspan="4" class="text-center muted py-4">No tickets yet.</td></tr>`;
}

function initUserDashboard() {
    wireLogout();
    requireRole("user").then((user) => {
        if (!user) return;
        loadUserTickets();
    });

    $("#ticketForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        clearAlert();

        try {
            await apiRequest("/tickets", {
                method: "POST",
                body: JSON.stringify({
                    title: $("#title").value,
                    description: $("#description").value,
                }),
            });
            event.target.reset();
            setAlert("Ticket created successfully.", "success");
            loadUserTickets();
        } catch (error) {
            setAlert(error.message);
        }
    });
}

async function loadSupportTickets() {
    const body = $("#ticketsBody");
    const { tickets } = await apiRequest("/tickets");
    body.innerHTML = tickets.length
        ? tickets
              .map(
                  (ticket) => `
                <tr>
                    <td>${formatTicketNumber(ticket.id)}</td>
                    <td>
                        <div class="fw-semibold">${ticket.title}</div>
                        <div class="small muted">${ticket.creator_name}</div>
                    </td>
                    <td>${statusBadge(ticket.status)}</td>
                    <td>${formatDate(ticket.created_at)}</td>
                    <td class="text-end">
                        <button class="btn btn-sm btn-outline-primary" data-ticket-id="${ticket.id}" data-action="details">Details</button>
                    </td>
                </tr>
            `
              )
              .join("")
        : `<tr><td colspan="5" class="text-center muted py-4">No tickets to manage.</td></tr>`;
}

async function openTicketDetails(ticketId) {
    const { ticket } = await apiRequest(`/tickets/${ticketId}`);
    $("#detailNumber").textContent = formatTicketNumber(ticket.id);
    $("#detailTitle").textContent = ticket.title;
    $("#detailRequester").textContent = `${ticket.creator_name} (${ticket.creator_email})`;
    $("#detailCreated").textContent = formatDate(ticket.created_at);
    $("#detailDescription").textContent = ticket.description;
    $("#statusSelect").value = ticket.status;
    $("#saveStatusButton").dataset.ticketId = ticket.id;

    const modal = bootstrap.Modal.getOrCreateInstance($("#ticketModal"));
    modal.show();
}

function initSupportDashboard() {
    wireLogout();
    requireRole("support").then((user) => {
        if (!user) return;
        loadSupportTickets();
    });

    $("#ticketsBody").addEventListener("click", (event) => {
        const button = event.target.closest("[data-action='details']");
        if (button) openTicketDetails(button.dataset.ticketId);
    });

    $("#saveStatusButton").addEventListener("click", async (event) => {
        clearAlert();
        try {
            await apiRequest(`/tickets/${event.target.dataset.ticketId}`, {
                method: "PUT",
                body: JSON.stringify({ status: $("#statusSelect").value }),
            });
            bootstrap.Modal.getInstance($("#ticketModal")).hide();
            setAlert("Ticket status updated.", "success");
            loadSupportTickets();
        } catch (error) {
            setAlert(error.message);
        }
    });
}

async function loadStats() {
    const stats = await apiRequest("/stats");
    $("#totalTickets").textContent = stats.total;
    $("#openTickets").textContent = stats.open;
    $("#inProgressTickets").textContent = stats.in_progress;
    $("#closedTickets").textContent = stats.closed;
}

async function loadManagerTickets() {
    const body = $("#ticketsBody");
    const { tickets } = await apiRequest("/tickets");
    body.innerHTML = tickets.length
        ? tickets
              .map(
                  (ticket) => `
                <tr>
                    <td>${formatTicketNumber(ticket.id)}</td>
                    <td>${ticket.title}</td>
                    <td>${ticket.creator_name}</td>
                    <td>${statusBadge(ticket.status)}</td>
                    <td>${formatDate(ticket.created_at)}</td>
                </tr>
            `
              )
              .join("")
        : `<tr><td colspan="5" class="text-center muted py-4">No ticket data yet.</td></tr>`;
}

function initManagerDashboard() {
    wireLogout();
    requireRole("manager").then((user) => {
        if (!user) return;
        loadStats();
        loadManagerTickets();
    });
}
