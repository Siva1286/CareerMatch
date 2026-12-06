export default function Sidebar({ activePage, onNavigate }) {
  const menuItems = [
    { name: "Dashboard", icon: "▦" },
    { name: "Resume Matcher", icon: "◎" },
    { name: "Jobs", icon: "▤" },
  ];

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-icon">C</div>
        <div>
          <h2>CareerMatch</h2>
          <span>AI CAREER PLATFORM</span>
        </div>
      </div>

      <div className="sidebar-label">WORKSPACE</div>

      <nav className="side-menu">
        {menuItems.map((item) => (
          <button
            key={item.name}
            className={`menu-item ${
              activePage === item.name ? "active" : ""
            }`}
            onClick={() => onNavigate(item.name)}
          >
            <span className="menu-icon">{item.icon}</span>
            {item.name}
          </button>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="help-card">
          <div className="help-icon">✦</div>
          <h3>Need career guidance?</h3>
          <p>Analyze your resume and discover your next opportunity.</p>
          <button onClick={() => onNavigate("Resume Matcher")}>
            Start matching →
          </button>
        </div>

        <div className="profile">
          <div className="avatar">U</div>
          <div>
            <strong>Career User</strong>
            <span>Candidate account</span>
          </div>
        </div>
      </div>
    </aside>
  );
}