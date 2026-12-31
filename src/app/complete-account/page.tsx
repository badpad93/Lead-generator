import type { Metadata } from "next";
import CompleteAccountClient from "./CompleteAccountClient";

export const metadata: Metadata = {
  title: "Complete Your Account",
  robots: { index: false, follow: false },
};

export default async function CompleteAccountPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <CompleteAccountClient nextParam={next ?? null} />;
}
