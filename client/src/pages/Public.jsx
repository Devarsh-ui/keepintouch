import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useParams,
} from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Bell,
  Check,
  ChevronDown,
  CircleHelp,
  FileText,
  Globe2,
  Heart,
  Image,
  LockKeyhole,
  Menu,
  MessageCircle,
  Mic,
  MonitorSmartphone,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Users,
  Video,
  Wifi,
  X,
} from "lucide-react";
import {
  Avatar,
  Brand,
  Busy,
  Field,
  InstallButton,
  ThemeSelect,
} from "../components/common";
import { request, showError } from "../store";

const links = [
  ["/", "Home"],
  ["/features", "Features"],
  ["/about", "About us"],
  ["/security", "Security & privacy"],
  ["/help", "Help center"],
  ["/contact", "Contact us"],
];
const features = [
  [
    MessageCircle,
    "Meaningful conversations",
    "Send messages and reactions, reply to the moments that matter, and keep the conversation going.",
  ],
  [
    Video,
    "Closer, face to face",
    "Start a one-to-one voice or video call with the people you care about.",
  ],
  [
    Image,
    "Share a little more",
    "Photos, videos, voice notes and documents belong right in your conversations.",
  ],
  [
    Users,
    "Your people, together",
    "Make a space for friends, family and the groups that bring you together.",
  ],
  [
    ShieldCheck,
    "Privacy in your hands",
    "Control who can find you, contact you, and see your profile and activity.",
  ],
  [
    MonitorSmartphone,
    "Take it with you",
    "Install Keep in Touch on supported devices and stay connected wherever you are.",
  ],
];
const faq = [
  [
    "Do I need a phone number to find friends?",
    "You can find friends by username or share a personal invitation link. Your phone number is private by default.",
  ],
  [
    "Can I install Keep in Touch?",
    "Yes. Supported browsers allow you to install the app. See the installation guide for your device.",
  ],
  [
    "Can I make calls over Wi-Fi?",
    "Yes. Voice and video calls require internet connectivity, microphone permissions and compatible network configuration.",
  ],
  [
    "How do I control my privacy?",
    "Open your privacy settings to manage profile visibility, connection requests, calls, and read receipts.",
  ],
];
export function PublicLayout() {
  const [menu, setMenu] = useState(false);
  const settings = useSelector((state) => state.settings);
  const location = useLocation();
  useEffect(() => setMenu(false), [location.pathname]);
  return (
    <div className="public-layout">
      <header className="site-header">
        <div className="site-nav">
          <Brand />
          <nav
            className={menu ? "site-links open" : "site-links"}
            aria-label="Main navigation"
          >
            {links.map(([url, name]) => (
              <NavLink key={url} to={url} end={url === "/"}>
                {name}
              </NavLink>
            ))}
          </nav>
          <div className="nav-actions">
            <ThemeSelect />
            <InstallButton compact className="nav-install" />
            <Link to="/login" className="nav-login">
              Log in
            </Link>
            <Link to="/register" className="btn btn-primary">
              Get started <ArrowUpRight size={15} />
            </Link>
            <button
              className="icon-button mobile-menu"
              onClick={() => setMenu(!menu)}
              aria-label="Toggle menu"
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      {settings.announcement && (
        <div className="public-announcement" role="status">
          {settings.announcement}
        </div>
      )}
      <Outlet />
      <footer className="site-footer">
        <div className="footer-grid">
          <div>
            <Brand />
            <p>
              {settings.brand?.tagline || "Stay close, no matter the distance."}
            </p>
            {settings.footer && <p>{settings.footer}</p>}
          </div>
          {[
            [
              "Product",
              [
                ["Features", "/features"],
                ["Messaging", "/features#messaging"],
                ["Voice and video calling", "/features#calling"],
                ["Install application", "/install"],
              ],
            ],
            [
              "Keep in Touch",
              [
                ["About us", "/about"],
                ["Contact us", "/contact"],
                ["Our mission", "/about#mission"],
              ],
            ],
            [
              "Support",
              [
                ["Help center", "/help"],
                ["Frequently asked questions", "/#faq"],
                ["System status", "/status"],
                ["Report an issue", "/contact"],
              ],
            ],
            [
              "Legal",
              [
                ["Privacy policy", "/privacy"],
                ["Terms and conditions", "/terms"],
                ["Community guidelines", "/guidelines"],
                ["Cookie policy", "/cookies"],
              ],
            ],
          ].map(([title, items]) => (
            <div key={title}>
              <h4>{title}</h4>
              {items.map(([label, url]) => (
                <Link key={label} to={url}>
                  {label}
                </Link>
              ))}
            </div>
          ))}
        </div>
        <div className="footer-bottom">
          <span>
            © {new Date().getFullYear()}{" "}
            {settings.brand?.name || "Keep in Touch"}
          </span>
          <span>
            <Globe2 size={15} /> Made for connection
          </span>
        </div>
      </footer>
    </div>
  );
}
function ProductPreview() {
  return (
    <div
      className="product-preview"
      aria-label="Illustration of Keep in Touch conversations"
    >
      <div className="preview-top">
        <span className="window-dots">
          <i />
          <i />
          <i />
        </span>
        <span>Keep in Touch</span>
        <LockKeyhole size={12} />
      </div>
      <div className="preview-body">
        <div className="preview-rail">
          <img src="/mark.svg" alt="" />
          <MessageCircle />
          <Users />
          <Phone />
          <Bell />
          <span className="preview-rail-avatar">A</span>
        </div>
        <div className="preview-list">
          <div className="preview-label">
            Messages <span>+</span>
          </div>
          <div className="preview-search">
            <Search size={13} /> Search conversations
          </div>
          {[
            ["AM", "Avery Morgan", "See you soon!", "2m"],
            ["JT", "Jordan Taylor", "That looks amazing", "12m"],
            ["FD", "Family circle", "Dinner this weekend?", "1h"],
            ["SL", "Sam Lee", "Sent a photo", "2h"],
          ].map(([initial, name, message, time], index) => (
            <div
              className={`preview-person ${index === 0 ? "current" : ""}`}
              key={name}
            >
              <span className={`preview-avatar tone-${index}`}>{initial}</span>
              <div>
                <b>{name}</b>
                <small>{message}</small>
              </div>
              <small>{time}</small>
            </div>
          ))}
        </div>
        <div className="preview-chat">
          <div className="preview-chat-top">
            <span className="preview-avatar tone-0">AM</span>
            <div>
              <b>Avery Morgan</b>
              <small>
                <i /> Online
              </small>
            </div>
            <Phone size={15} />
            <Video size={17} />
          </div>
          <div className="preview-messages">
            <small>Today</small>
            <div className="preview-bubble">
              Hey! Have you had a chance to look at the photos?
            </div>
            <div className="preview-bubble sent">
              Just did. That sunrise was incredible!
            </div>
            <div className="preview-bubble">
              We should plan another trip soon.
            </div>
            <div className="preview-bubble sent">
              Absolutely. Let's catch up tonight? <Check size={12} />
            </div>
            <div className="preview-bubble">See you soon! ✨</div>
          </div>
          <div className="preview-compose">
            <span>Type a message...</span>
            <Mic size={14} />
            <span className="preview-send">
              <Send size={14} />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
export function Home() {
  const settings = useSelector((state) => state.settings);
  const questions =
    settings.faq?.map(({ question, answer }) => [question, answer]) || faq;
  return (
    <main>
      <section className="hero wrap">
        <div className="hero-copy">
          <div className="eyebrow">
            <span /> COMMUNICATION, MADE PERSONAL
          </div>
          {settings.home?.headline ? (
            <h1>{settings.home.headline}</h1>
          ) : (
            <h1>
              Life feels better
              <br />
              when we <em>stay close.</em>
            </h1>
          )}
          <p>
            {settings.home?.description ||
              "Make the distance disappear. Share moments, start conversations, and be there for the people who matter, all in one thoughtful space."}
          </p>
          <div className="hero-actions">
            <Link className="btn btn-primary btn-lg" to="/register">
              Get started <ArrowRight size={19} />
            </Link>
            <Link className="btn btn-outline btn-lg" to="/login">
              Log in
            </Link>
          </div>
          <div className="hero-install">
            <InstallButton />
            <span>Available across your devices</span>
          </div>
        </div>
        <div className="hero-visual">
          <div className="visual-orbit orbit-one" />
          <div className="visual-orbit orbit-two" />
          <ProductPreview />
          <div className="floating-call">
            <div className="floating-call-icon">
              <Video size={20} />
            </div>
            <div>
              <strong>Make time for a call</strong>
              <small>A little closer, every day.</small>
            </div>
          </div>
          <div className="floating-safe">
            <ShieldCheck size={17} /> Privacy controls
          </div>
        </div>
      </section>
      <section className="feature-band">
        <div className="wrap">
          <div className="section-title">
            <span className="eyebrow">CONNECTED IN EVERY WAY</span>
            <h2>Everything that brings you closer.</h2>
            <p>Simple tools for the way you really communicate.</p>
          </div>
          <div className="feature-grid">
            {features.map(([Icon, title, description]) => (
              <article className="feature-card" key={title}>
                <span className="feature-icon">
                  <Icon size={25} />
                </span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
          <Link to="/features" className="text-link">
            Explore all features <ArrowRight size={17} />
          </Link>
        </div>
      </section>
      <section className="wrap how-section">
        <div>
          <span className="eyebrow">GETTING STARTED</span>
          <h2>From a hello to a connection.</h2>
          <p>
            Keep in Touch makes it easy to find your people and make every
            moment count.
          </p>
        </div>
        <ol>
          {[
            [
              "Create your account",
              "Register and verify your email to get started.",
            ],
            [
              "Find your people",
              "Search by username or send a personal invitation.",
            ],
            [
              "Make it personal",
              "Send a message, share a memory, or start a call.",
            ],
          ].map(([title, body], i) => (
            <li key={title}>
              <span>{i + 1}</span>
              <div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section id="faq" className="wrap faq-section">
        <div className="section-title">
          <h2>A few things you might wonder.</h2>
        </div>
        <div className="faq-list">
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>
                {question}
                <ChevronDown size={18} />
              </summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
      <section className="cta-section wrap">
        <div>
          <h2>
            {settings.home?.callToAction ||
              "Don't let distance get in the way."}
          </h2>
          <p>Make your next conversation happen today.</p>
        </div>
        <Link className="btn btn-primary btn-lg" to="/register">
          Get started <ArrowRight size={18} />
        </Link>
      </section>
    </main>
  );
}
function PageIntro({ title, description }) {
  return (
    <div className="page-intro">
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  );
}
export function Features() {
  const settings = useSelector((state) => state.settings.features);
  return (
    <main className="wrap content-page">
      <PageIntro
        title={settings?.title || "A better way to keep in touch"}
        description={
          settings?.description ||
          "Explore the communication tools available to you."
        }
      />
      <div className="feature-grid">
        {[
          ...features,
          [
            Mic,
            "Voice messages",
            "Record and preview a voice note before sharing.",
          ],
          [
            FileText,
            "Document sharing",
            "Share supported files directly with your connections.",
          ],
          [
            Heart,
            "Friend invitations",
            "Share a personal link and connect by mutual consent.",
          ],
          [
            Bell,
            "Notifications",
            "Stay updated with in-app and supported browser notifications.",
          ],
          [
            LockKeyhole,
            "Device management",
            "Review active login sessions and revoke access.",
          ],
        ].map(([Icon, title, body], i) => (
          <article
            className="feature-card"
            id={i === 0 ? "messaging" : i === 1 ? "calling" : undefined}
            key={title}
          >
            <span className="feature-icon">
              <Icon />
            </span>
            <h3>{title}</h3>
            <p>{body}</p>
          </article>
        ))}
      </div>
    </main>
  );
}
export function About() {
  const about = useSelector((state) => state.settings.about);
  return (
    <main className="wrap content-page">
      <PageIntro
        title="The people who matter, closer."
        description={
          about?.description ||
          "Keep in Touch is an independent communication platform created to make everyday connections easier."
        }
      />
      <section className="article-grid">
        <article id="mission">
          <h2>Our mission</h2>
          <p>
            {about?.mission ||
              "Make meaningful communication accessible and simple, with practical tools for conversations, calls and shared memories."}
          </p>
        </article>
        <article>
          <h2>Our vision</h2>
          <p>
            {about?.vision ||
              "A connected world where distance no longer prevents people from being present for each other."}
          </p>
        </article>
        <article>
          <h2>Our approach to privacy</h2>
          <p>
            Give people control of who can contact them, how their information
            appears and which devices access their account.
          </p>
        </article>
        <article>
          <h2>Our future direction</h2>
          <p>
            {about?.future ||
              "Keep building on a dependable communication foundation, guided by how people actually use it."}
          </p>
        </article>
      </section>
    </main>
  );
}
export function Security() {
  return (
    <main className="wrap content-page">
      <PageIntro
        title="Your privacy, your choice."
        description="Understand the controls and protections built into Keep in Touch."
      />
      <div className="article-grid">
        {[
          [
            "Know your account is yours",
            "Email verification and hashed passwords protect account access.",
          ],
          [
            "Manage your sessions",
            "Review and revoke device sessions at any time.",
          ],
          [
            "Decide who can contact you",
            "Profile visibility, connection requests, calls and read receipts are configurable.",
          ],
          [
            "Private attachments",
            "Conversation attachments require authorization and use expiring media access links.",
          ],
          [
            "Calling transport",
            "WebRTC encrypts call media in transit. Text messages are stored on our servers.",
          ],
          [
            "Your data",
            "Delete your account using security settings. Shared messages may remain for their recipients.",
          ],
        ].map(([title, body]) => (
          <article key={title}>
            <ShieldCheck size={25} />
            <h2>{title}</h2>
            <p>{body}</p>
          </article>
        ))}
      </div>
      <Link to="/privacy" className="text-link">
        Read our privacy policy <ArrowRight size={16} />
      </Link>
    </main>
  );
}
export function Contact() {
  const support = useSelector((state) => state.settings.brand?.support);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await request(
        "post",
        "/public/contact",
        Object.fromEntries(new FormData(event.currentTarget)),
      );
      setResult(
        `Your inquiry was received. Reference: ${result.reference}${result.confirmationSent ? "" : " The confirmation email could not be sent."}`,
      );
      event.target.reset();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="wrap content-page">
      <PageIntro
        title="Let's talk."
        description="Questions, feedback, or something that isn't working? Send us a message."
      />
      {support && (
        <p className="text-center">
          Email support at <a href={`mailto:${support}`}>{support}</a>.
        </p>
      )}
      <form className="form-card contact-form" onSubmit={submit}>
        <Field label="Full name" name="name" required />
        <Field label="Email address" type="email" name="email" required />
        <Field label="Subject" name="subject" required />
        <Field label="Inquiry category">
          <select name="category" className="form-select">
            {[
              "General inquiry",
              "Technical support",
              "Account issue",
              "Privacy and security",
              "Bug report",
              "Feature suggestion",
              "Other",
            ].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <Field label="Message">
          <textarea
            className="form-control"
            name="message"
            minLength={10}
            rows={6}
            required
          />
        </Field>
        <input
          name="website"
          className="d-none"
          tabIndex={-1}
          autoComplete="off"
        />
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Sending…" : "Send message"} <Send size={16} />
        </button>
        {result && (
          <p role="status" className="success-text">
            {result}
          </p>
        )}
      </form>
    </main>
  );
}
export function Help() {
  const configured = useSelector((state) => state.settings.faq);
  const [articles, setArticles] = useState([]);
  const [query, setQuery] = useState("");
  useEffect(() => {
    request("get", "/public/articles").then(setArticles).catch(showError);
  }, []);
  const defaults = (
    configured?.map(({ question, answer }) => [question, answer]) || faq
  ).map(([title, body]) => ({
    title,
    body,
    category: "Getting started",
  }));
  defaults.push(
    {
      category: "Account and registration",
      title: "I haven't received my verification code",
      body: "Check your spam folder and the address you entered. Wait 60 seconds before resending. Codes expire after five minutes.",
    },
    {
      category: "Messaging",
      title: "How do I edit or delete a message?",
      body: "Open the message actions menu to edit your own text, remove a message for yourself or delete your own message for everyone.",
    },
    {
      category: "Voice and video calls",
      title: "Why can't I connect a call?",
      body: "Check microphone and camera permissions, network connectivity, and whether your connection is available. Some networks require TURN relay connectivity.",
    },
    {
      category: "Media sharing",
      title: "Which files can I share?",
      body: "Use the attachment button to share supported pictures, videos, audio and PDF, text or modern Office documents. Upload limits depend on platform configuration.",
    },
    {
      category: "Connections and invitations",
      title: "How do I invite a friend?",
      body: "Open Connections and select Invite a friend. Copy or share the invitation link. Your friend reviews the invitation after verifying their account.",
    },
    {
      category: "Groups",
      title: "How do I manage a group?",
      body: "Open the conversation details panel to view members and group settings. Administrators can manage members and permissions.",
    },
    {
      category: "Privacy and security",
      title: "How can I revoke an active device?",
      body: "In Settings, open Sessions to review your login sessions and revoke devices you no longer use.",
    },
    {
      category: "PWA installation",
      title: "Where can I install the application?",
      body: "Use Install app where supported, or consult the device-specific instructions on the installation page.",
    },
    {
      category: "Troubleshooting",
      title: "What can I do when I am offline?",
      body: "Reconnect to the internet to send messages and make calls. The installed app can load its saved interface while offline.",
    },
  );
  const filtered = [...defaults, ...articles].filter((row) =>
    `${row.title} ${row.body} ${row.category}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <main className="wrap content-page">
      <PageIntro
        title="How can we help?"
        description="Find answers about your account and conversations."
      />
      <div className="search-box help-search">
        <Search />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search help articles"
          aria-label="Search help articles"
        />
      </div>
      <div className="faq-list">
        {filtered.map((row, i) => (
          <details key={row._id || i}>
            <summary>
              {row.title}
              <ChevronDown size={18} />
            </summary>
            <p className="muted">{row.category}</p>
            <p>{row.body}</p>
          </details>
        ))}
        {!filtered.length && <p>No matching articles.</p>}
      </div>
      <Link to="/contact" className="text-link">
        Contact support <ArrowRight size={16} />
      </Link>
    </main>
  );
}
export function Install() {
  return (
    <main className="wrap content-page">
      <PageIntro
        title="Keep in Touch, wherever you go."
        description="Install the web application on your device for quick access."
      />
      <InstallButton instructions />
      <div className="article-grid">
        {[
          [
            "Android",
            "Open the site in Chrome, tap the menu and choose Install app or Add to Home screen.",
          ],
          [
            "iPhone and iPad",
            "Open in Safari, use the Share menu, and choose Add to Home Screen.",
          ],
          [
            "Windows",
            "In a supported browser, use the install icon in the address bar or the browser menu.",
          ],
          [
            "macOS",
            "Use the browser installation option where available, or Add to Dock in Safari.",
          ],
        ].map(([title, body]) => (
          <article key={title}>
            <MonitorSmartphone />
            <h2>{title}</h2>
            <p>{body}</p>
          </article>
        ))}
      </div>
    </main>
  );
}
export function Status() {
  const [data, setData] = useState(null);
  useEffect(() => {
    request("get", "/public/status").then(setData).catch(showError);
  }, []);
  return (
    <main className="wrap content-page">
      <PageIntro
        title="System status"
        description="Current service health and published incidents."
      />
      {!data ? (
        <Busy />
      ) : (
        <>
          <div className="status-list">
            {Object.entries(data)
              .filter(([key]) => key !== "incidents")
              .map(([key, value]) => (
                <div key={key}>
                  <span>{key}</span>
                  <span
                    className={
                      value === "operational" ? "success-text" : "muted"
                    }
                  >
                    <Wifi size={17} /> {value}
                  </span>
                </div>
              ))}
          </div>
          <h2>Incident history</h2>
          {data.incidents.map((row) => (
            <article className="feature-card" key={row._id}>
              <h3>{row.title}</h3>
              <p>{row.detail}</p>
              <small>{row.status}</small>
            </article>
          ))}
          {!data.incidents.length && <p>No published incidents.</p>}
        </>
      )}
    </main>
  );
}
const policies = {
  privacy: [
    "Privacy Policy",
    "We collect account information, session data, communications and files you choose to share. Phone numbers are private by default. Message data is stored to make messaging available. Profile settings control visibility. Authorized administrators may review reports and explicitly submitted evidence. You may request deletion through account settings.",
  ],
  terms: [
    "Terms and Conditions",
    "You must use the service lawfully and respect other users. Keep your credentials secure. Account access may be restricted for abuse. Service availability may vary.",
  ],
  guidelines: [
    "Community Guidelines",
    "Treat others respectfully. Do not engage in harassment, spam, impersonation, threats or sharing unlawful material. Report abuse using the reporting tools.",
  ],
  cookies: [
    "Cookie Policy",
    "The refresh session cookie supports authentication. Local storage remembers appearance settings. The service worker stores application shell resources.",
  ],
  deletion: [
    "Account Deletion",
    "Open Settings and reauthenticate. Confirm deletion to remove personal profile information and revoke sessions. Shared messages may remain accessible to their recipients.",
  ],
};
export function PolicyPage({ slug }) {
  const [policy, setPolicy] = useState(null);
  useEffect(() => {
    if (slug !== "deletion")
      request("get", `/public/policy/${slug}`)
        .then(setPolicy)
        .catch(() => {});
  }, [slug]);
  const [title, body] = policies[slug];
  return (
    <main className="wrap content-page legal-page">
      <PageIntro
        title={policy?.title || title}
        description={
          policy
            ? `Effective ${new Date(policy.effectiveAt).toLocaleDateString()}`
            : "Draft for review before public deployment"
        }
      />
      <p>{policy?.body || body}</p>
    </main>
  );
}
export function SystemPage({
  title = "Page not found",
  message = "The page you requested could not be found.",
}) {
  return (
    <main className="system-page">
      <Brand />
      <h1>{title}</h1>
      <p>{message}</p>
      <Link to="/" className="btn btn-primary">
        Back to home
      </Link>
    </main>
  );
}
export function PublicProfile() {
  const { username } = useParams();
  const current = useSelector((state) => state.user);
  const [person, setPerson] = useState(null);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  useEffect(() => {
    request("get", `/public/profile/${username}`)
      .then(setPerson)
      .catch(() => setError("Profile unavailable"));
  }, [username]);
  return (
    <main className="wrap content-page">
      <div className="public-profile form-card">
        {error ? (
          <p role="alert">{error}</p>
        ) : person ? (
          <>
            <Avatar person={person} size={84} />
            <h1>{person.name}</h1>
            <p>@{person.username}</p>
            <p>{person.about}</p>
            {current?._id === person._id ? (
              <Link to="/app/profile" className="btn btn-primary">
                Edit your profile
              </Link>
            ) : current ? (
              <button
                disabled={sent}
                className="btn btn-primary"
                onClick={() =>
                  request("post", "/users/connections", { user: person._id })
                    .then(() => setSent(true))
                    .catch(showError)
                }
              >
                {sent ? "Request sent" : "Connect"}
              </button>
            ) : (
              <Link className="btn btn-primary" to="/login">
                Sign in to connect
              </Link>
            )}
          </>
        ) : (
          <Busy />
        )}
      </div>
    </main>
  );
}
