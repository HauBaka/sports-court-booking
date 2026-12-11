export default function Field({ label, htmlFor, error, children }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error && (
        <span className="field__err" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
