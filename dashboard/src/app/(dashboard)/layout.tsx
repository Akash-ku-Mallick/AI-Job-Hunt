import Navigation from "@/components/ui/Navigation";

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex flex-col md:flex-row min-h-screen w-full relative max-h-screen">
      <Navigation />
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden h-[calc(100vh-10px)]">
        {children}
      </div>
    </div>
  );
}
