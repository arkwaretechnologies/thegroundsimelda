import { LandingPage } from "@/components/marketing/landing-page";
import { getPublicMembershipOffer } from "@/lib/marketing/public-membership-offer";
import {
  getPublicSchedule,
  getPublicTournaments,
} from "@/lib/marketing/public-schedule";

/** Refresh availability at most once a minute. */
export const revalidate = 60;

export default async function Page() {
  const [schedule, tournaments, membershipOffer] = await Promise.all([
    getPublicSchedule(),
    getPublicTournaments(),
    getPublicMembershipOffer(),
  ]);
  return (
    <LandingPage
      schedule={schedule}
      tournaments={tournaments}
      membershipOffer={membershipOffer}
    />
  );
}
