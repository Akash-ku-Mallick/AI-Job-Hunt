import Navigation from "@/components/ui/Navigation";
import BehaviorTracker from "@/components/analytics/BehaviorTracker";

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex flex-col md:flex-row min-h-screen w-full relative max-h-screen">
      <BehaviorTracker />
      <Navigation />
      {/* Scroll container. Pages must not shrink to its height, or their sticky PageHeader unsticks after one screen.
          `relative` keeps absolute descendants (e.g. sr-only tables) inside it; otherwise they stretch the document and leave a blank band below. */}
      <div className="relative flex-1 flex flex-col min-w-0 overflow-x-hidden h-[calc(100vh-10px)] [&>*]:shrink-0">
        {children}
      </div>
    </div>
  );
}
