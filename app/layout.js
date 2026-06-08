import "./globals.css";

export const metadata = {
  title: "Clarity",
  description: "Live meeting assistant that surfaces context as you talk.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
