
"use strict";

// Reuse the last selected dashboard theme on the authentication page.
try {
    const lastTheme = localStorage.getItem("todoDaily_lastTheme");
    if (["black-red", "white-blue", "black-purple", "pink-blue", "peach-coral", "mint-teal"].includes(lastTheme)) {
        document.documentElement.dataset.theme = lastTheme;
    }
} catch {}

const $ = id => document.getElementById(id);

const form = $("authForm");
const loginTab = $("loginTab");
const signupTab = $("signupTab");
const emailInput = $("email");
const passwordInput = $("password");
const confirmInput = $("confirmPassword");

let mode = "login";

// Accounts are stored locally for this demo.
function readAccounts() {
    try {
        const value = JSON.parse(localStorage.getItem("todoDaily_accounts") || "{}");
        return value && typeof value === "object" && !Array.isArray(value)
            ? value : {};
    } catch {
        return {};
    }
}

function validEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function setSession(email) {
    // The session is always kept on this device until the user logs out,
    // so returning to the link on the same device never asks for login again.
    sessionStorage.removeItem("todoDaily_session");
    localStorage.setItem("todoDaily_session", email);
}

function clearErrors() {
    ["emailError", "passwordError", "confirmError", "formError"].forEach(id => {
        $(id).textContent = "";
    });
}

function setMode(nextMode) {
    mode = nextMode;
    const login = mode === "login";

    clearErrors();
    loginTab.classList.toggle("active", login);
    signupTab.classList.toggle("active", !login);
    loginTab.setAttribute("aria-selected", String(login));
    signupTab.setAttribute("aria-selected", String(!login));

    $("formTitle").textContent = login ? "Welcome back." : "CREATE AN ACCOUNT";
    $("formSubtitle").textContent = login
        ? "Sign in and get back in your flow."
        : "Start building better habits today.";
    $("submitText").textContent = login ? "Sign in" : "Create account";
    $("confirmGroup").hidden = login;
    confirmInput.required = !login;
    passwordInput.autocomplete = login ? "current-password" : "new-password";

    $("authSwitch").firstChild.textContent = login
        ? "New to TO DO Daily? "
        : "Already have an account? ";
    $("switchMode").textContent = login ? "Create an account" : "Login";
}

loginTab.addEventListener("click", () => setMode("login"));
signupTab.addEventListener("click", () => setMode("signup"));
$("switchMode").addEventListener("click", () => {
    setMode(mode === "login" ? "signup" : "login");
});

function connectPasswordToggle(input, button) {
    button.addEventListener("click", () => {
        const reveal = input.type === "password";
        input.type = reveal ? "text" : "password";
        button.textContent = reveal ? "Hide" : "Show";
        button.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
    });
}

connectPasswordToggle(passwordInput, $("passwordToggle"));
connectPasswordToggle(confirmInput, $("confirmToggle"));

[emailInput, passwordInput, confirmInput].forEach(input => {
    input.addEventListener("input", clearErrors);
});

// Resume an existing valid session.
function getSessionEmail() {
    return localStorage.getItem("todoDaily_session") ||
        sessionStorage.getItem("todoDaily_session") || "";
}

const existingEmail = getSessionEmail();
if (existingEmail) {
    const existingAccount = readAccounts()[existingEmail];

    if (existingAccount) {
        // Upgrade any older tab-only session so it survives closing the browser.
        try { localStorage.setItem("todoDaily_session", existingEmail); } catch {}
        if (!existingAccount.verified) {
            window.location.replace("verify.html");
        } else if (!existingAccount.profileComplete) {
            window.location.replace("profile.html");
        } else {
            window.location.replace("todo.html");
        }
    } else {
        localStorage.removeItem("todoDaily_session");
        sessionStorage.removeItem("todoDaily_session");
    }
}

form.addEventListener("submit", event => {
    event.preventDefault();
    clearErrors();

    const email = emailInput.value.trim().toLowerCase();
    const password = passwordInput.value;
    let valid = true;

    if (!email || !validEmail(email)) {
        $("emailError").textContent = email
            ? "Please enter a valid email address."
            : "Please enter your email address.";
        valid = false;
    }

    if (!password || password.length < 6) {
        $("passwordError").textContent = !password
            ? "Please enter your password."
            : "Password must be at least 6 characters.";
        valid = false;
    }

    if (mode === "signup" && password !== confirmInput.value) {
        $("confirmError").textContent = "Passwords do not match.";
        valid = false;
    }

    if (!valid) return;

    submitCloud(email, password);
});

async function submitCloud(email, password) {
    const button = form.querySelector("button[type=submit]");
    const setBusy = busy => { if (button) button.disabled = busy; $("submitText").textContent = busy ? "Please wait..." : (mode === "login" ? "Sign in" : "Create account"); };
    if (!window.TDCloud || !window.TDCloud.available) { $("formError").textContent = "Could not reach the server. Check your internet and reload."; return; }
    setBusy(true);
    try {
        const accounts = readAccounts();
        if (mode === "signup") {
            const res = await TDCloud.signUp(email, password);
            if (res.error) { $("formError").textContent = res.error; return; }
            if (!res.existing) {
                accounts[email] = { verified: true, profileComplete: false, username: "", dob: "", gender: "" };
                localStorage.setItem("todoDaily_accounts", JSON.stringify(accounts));
                setSession(email);
                window.location.href = "profile.html";
                return;
            }
            // The email already had an account: this was really a login (already done), so continue like one.
        } else {
            const res = await TDCloud.signIn(email, password);
            if (res.error) { $("formError").textContent = res.error; return; }
        }
        const latest = readAccounts();
        if (!latest[email]) latest[email] = { verified: true, profileComplete: false, username: "", dob: "", gender: "" };
        latest[email].verified = true;
        localStorage.setItem("todoDaily_accounts", JSON.stringify(latest));
        setSession(email);
        window.location.href = latest[email].profileComplete ? "todo.html" : "profile.html";
    } catch {
        $("formError").textContent = "Something went wrong. Please try again.";
    } finally { setBusy(false); }
}
