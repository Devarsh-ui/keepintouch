import React, { useState } from "react";
import { Link, useNavigate, useLocation, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
} from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import { Brand, Busy, Field, ThemeSelect } from "../components/common";
import { isPwaStandalone, request, errorText, session } from "../store";

export function PasswordField({
  name = "password",
  label = "Password",
  ...props
}) {
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label}>
      <div className="password-wrap">
        <input
          className="form-control"
          name={name}
          type={visible ? "text" : "password"}
          required
          {...props}
        />
        <button
          type="button"
          className="icon-button"
          aria-label={visible ? "Hide password" : "Show password"}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </Field>
  );
}
const titles = {
  login: [
    "Welcome back",
    "Good to see you again. Let’s pick up where you left off.",
  ],
  register: [
    "Make a little room for connection.",
    "Create your Keep in Touch account.",
  ],
  verify: ["Check your inbox", "Enter the six-digit code sent to your email."],
  forgot: [
    "Forgot your password?",
    "Enter your email to request a recovery code.",
  ],
  reset: [
    "Set a new password",
    "Use the verification code sent to your email.",
  ],
};
export function AuthPage({ mode }) {
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [address, setAddress] = useState(
    new URLSearchParams(useLocation().search).get("email") || "",
  );
  const [cooldown, setCooldown] = useState(false);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const invite = sessionStorage.getItem("kit-invite");
  const [title, description] = titles[mode];
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget));
      if (mode === "register") {
        data.phone = `${data.country}${data.phone.replace(/^0+/, "")}`;
        delete data.country;
        data.terms = Boolean(data.terms);
        await request("post", "/auth/register", data);
        navigate(`/verify?email=${encodeURIComponent(data.email)}`);
      } else {
        if (mode === "login") data.remember = Boolean(data.remember);
        if (mode === "login" || mode === "verify") {
          data.pwa = isPwaStandalone();
        }
        const result = await request("post", `/auth/${mode}`, data);
        if (mode === "login" || mode === "verify") {
          dispatch(session(result));
          navigate(
            invite
              ? `/invite/${invite}`
              : result.user.role === "admin"
                ? "/admin"
                : mode === "verify"
                  ? "/app/profile"
                  : "/app/chats",
          );
        } else if (mode === "forgot")
          navigate(`/reset?email=${encodeURIComponent(data.email)}`);
        else navigate("/login");
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    setError("");
    try {
      await request("post", "/auth/resend", {
        email: address,
        purpose: mode === "reset" ? "reset" : "registration",
      });
      setNotice("If eligible, a new code has been sent.");
      setCooldown(true);
      setTimeout(() => setCooldown(false), 60000);
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <div className="auth-layout">
      <aside className="auth-art">
        <Brand />
        <div className="auth-orbit">
          <div />
          <div />
          <div />
          <span>
            <Mail size={50} />
          </span>
        </div>
        <div className="auth-art-copy">
          <h2>
            Good things happen
            <br />
            when we keep in touch.
          </h2>
          <p>Stay close, no matter the distance.</p>
        </div>
        <span>© {new Date().getFullYear()} Keep in Touch</span>
      </aside>
      <main className="auth-main">
        <div className="auth-top">
          <Link to="/" className="text-link">
            <ArrowLeft size={17} /> Home
          </Link>
          <ThemeSelect />
        </div>
        <div className="auth-form-wrap">
          <h1>{title}</h1>
          <p>{description}</p>
          <form onSubmit={submit} className="auth-form">
            {mode === "register" && (
              <>
                <Field
                  label="Full name"
                  name="name"
                  autoComplete="name"
                  required
                />
                <Field
                  label="Username"
                  name="username"
                  autoComplete="username"
                  required
                  minLength={3}
                  maxLength={24}
                  pattern="[A-Za-z0-9_]+"
                />
              </>
            )}
            {mode === "login" ? (
              <Field
                label="Email or username"
                name="identifier"
                autoComplete="username"
                required
              />
            ) : (
              <Field
                label="Email address"
                name="email"
                type="email"
                autoComplete="email"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                required
              />
            )}
            {mode === "register" && (
              <div className="phone-fields">
                <Field
                  label="Country code"
                  name="country"
                  defaultValue="+91"
                  pattern="\+[0-9]{1,4}"
                  required
                />
                <Field label="Phone number" name="phone" type="tel" required />
              </div>
            )}
            {["verify", "reset"].includes(mode) && (
              <Field
                label="Verification code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
              />
            )}
            {["login", "register", "reset"].includes(mode) && (
              <PasswordField
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                minLength={mode === "login" ? 1 : 8}
              />
            )}
            {mode === "register" && (
              <>
                <PasswordField
                  name="confirmPassword"
                  label="Confirm password"
                  autoComplete="new-password"
                />
                <small className="muted">
                  At least 8 characters, with uppercase, lowercase, number and
                  symbol.
                </small>
                <label className="checkbox-row">
                  <input type="checkbox" name="terms" required />{" "}
                  <span>
                    I accept the <Link to="/terms">Terms</Link> and{" "}
                    <Link to="/privacy">Privacy Policy</Link>.
                  </span>
                </label>
              </>
            )}
            {mode === "login" && (
              <div className="auth-options">
                <label className="checkbox-row">
                  <input type="checkbox" name="remember" /> Remember me
                </label>
                <Link to="/forgot">Forgot password?</Link>
              </div>
            )}
            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
            {notice && (
              <p className="success-text" role="status">
                {notice}
              </p>
            )}
            <button className="btn btn-primary auth-submit" disabled={busy}>
              {busy
                ? "Please wait…"
                : {
                    login: "Log in",
                    register: "Create account",
                    verify: "Verify email",
                    forgot: "Send code",
                    reset: "Reset password",
                  }[mode]}{" "}
              <ArrowRight size={18} />
            </button>
            {["verify", "reset"].includes(mode) && (
              <button
                className="btn btn-outline"
                type="button"
                disabled={cooldown || !address}
                onClick={resend}
              >
                {cooldown ? "Code sent. Wait 60 seconds" : "Resend code"}
              </button>
            )}
          </form>
          <div className="auth-switch">
            {mode === "login" ? (
              <>
                New to Keep in Touch?{" "}
                <Link to="/register">Create an account</Link>
              </>
            ) : mode === "register" ? (
              <>
                Already a member? <Link to="/login">Log in</Link>
              </>
            ) : (
              <Link to="/login">Back to login</Link>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
export function Invite() {
  const { token } = useParams();
  const user = useSelector((state) => state.user);
  const navigate = useNavigate();
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState("");
  React.useEffect(() => {
    sessionStorage.setItem("kit-invite", token);
    if (user)
      request("get", `/users/invitations/${token}`)
        .then(setDetail)
        .catch((err) => setError(errorText(err)));
  }, [token, user?._id]);
  async function accept() {
    try {
      await request("post", `/users/invitations/${token}`);
      sessionStorage.removeItem("kit-invite");
      navigate("/app/chats");
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <main className="system-page">
      <Brand />
      <div className="empty-icon">
        <Mail />
      </div>
      <h1>You're invited to connect.</h1>
      {error ? (
        <p className="form-error">{error}</p>
      ) : user ? (
        detail ? (
          <>
            <p>
              {detail.owner?.name} invited you{" "}
              {detail.group ? "to join a group" : "to connect"}.
            </p>
            <button className="btn btn-primary" onClick={accept}>
              Accept invitation
            </button>
            <Link to="/app/chats">Decline</Link>
          </>
        ) : (
          <Busy />
        )
      ) : (
        <>
          <p>Join Keep in Touch to review and accept this invitation.</p>
          <Link className="btn btn-primary" to="/register">
            Create account
          </Link>
          <Link to="/login">Sign in</Link>
        </>
      )}
    </main>
  );
}
