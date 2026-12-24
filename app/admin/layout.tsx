import type { Metadata } from "next";
import "./admin.css";
export const metadata: Metadata = { title: "XMAS dashboard", robots: { index: false, follow: false }, alternates: { canonical: null }, openGraph: null, twitter: null };
export default function Layout({ children }: { children: React.ReactNode }) { return <div className="adm">{children}</div>; }
