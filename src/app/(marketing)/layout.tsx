import { SiteFooter, SiteHeader } from "@/components/marketing/site-chrome";
import { AuthModalProvider } from "@/components/marketing/auth-modal";
import { getPublicMembershipOffer } from "@/lib/marketing/public-membership-offer";

export const revalidate = 60;

export default async function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const membershipOffer = await getPublicMembershipOffer();
  const showMembershipNav = membershipOffer.enabled;

  return (
    <AuthModalProvider>
      <div className="theme-grounds min-h-screen">
        <SiteHeader showMembershipNav={showMembershipNav} />
        <main>{children}</main>
        <SiteFooter showMembershipNav={showMembershipNav} />
        <div aria-hidden className="grain" />
      </div>
    </AuthModalProvider>
  );
}
