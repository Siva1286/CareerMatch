export default function Header({ activePage }) {
  return (
    <header className="top-header">
      <div>
        <p className="breadcrumb">Workspace / {activePage}</p>
        <h1>{activePage}</h1>
      </div>

      <div className="header-actions">
        <div className="status-pill">
          <span className="status-dot"></span>
          CareerMatch AI
        </div>

        <div className="header-avatar">U</div>
      </div>
    </header>
  );
}