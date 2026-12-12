import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "TimeShift Sandbox",
  description: "Time-travel testing environment for banking operations",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
