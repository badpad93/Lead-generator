import type { Metadata } from "next";
import { Suspense } from "react";
import GoalsManager from "./GoalsManager";

export const metadata: Metadata = {
  title: "My goals",
  robots: { index: false, follow: false },
};

export default function GoalsPage() {
  return (
    <Suspense fallback={null}>
      <GoalsManager />
    </Suspense>
  );
}
