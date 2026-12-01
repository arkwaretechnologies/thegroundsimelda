import { NextResponse } from "next/server";
import { getPublicMembershipOffer } from "@/lib/marketing/public-membership-offer";

/** Align with marketing homepage cache. */
export const revalidate = 60;

export async function GET() {
  const offer = await getPublicMembershipOffer();
  return NextResponse.json(offer);
}