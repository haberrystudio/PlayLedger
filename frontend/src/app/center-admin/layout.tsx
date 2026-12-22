import "./theme.css";

/** Marks every user-side page so the black and lime theme in theme.css applies here and not to super-admin. */
export default function CenterAdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="gl">{children}</div>;
}
