import "@rider-driver/app/globals.css";
import { PwaRegistrar } from "@goboda/ui";

export const metadata = {
  title: "Go.boda Rider-Driver",
  manifest: "/rider-driver/manifest.webmanifest",
};

export default function RiderDriverLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <PwaRegistrar swPath="/rider-driver/sw.js" />
      {children}
    </>
  );
}
