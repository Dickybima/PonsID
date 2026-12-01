import Link from "next/link";
import { burnLive, config } from "@/lib/config";
import { TokenBadge } from "@/components/TokenBadge";

export default function Burn() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-24 text-center">
      <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-ink">Coming soon</span>
      <h1 className="display mt-5 text-5xl sm:text-6xl">${config.burnToken} buyback & burn analytics</h1>
      <p className="mx-auto mt-4 max-w-lg text-ink-2">
        {burnLive
          ? `Half of every name fee is already set aside onchain for buying back and burning $${config.burnToken}. The dashboard with burn figures opens once $${config.burnToken} is live on ${config.launchpad.name}.`
          : config.token
            ? `$${config.burnToken} is live. A buyback & burn from name fees is not active yet: for now, name fees go to the team. This page will show the burn figures if and when it starts.`
            : `A buyback & burn of $${config.burnToken} is planned once the token is live on ${config.launchpad.name}. Until then, name fees go to the team. This page will show the burn figures when it starts.`}
      </p>
      <div className="mt-6 flex justify-center"><TokenBadge /></div>
      <Link href="/" className="btn btn-brand mt-8">Claim a .{config.suffix} name</Link>
    </div>
  );
}
