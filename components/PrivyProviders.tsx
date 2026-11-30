"use client";

import { PrivyProvider } from "@privy-io/react-auth";
import { config } from "@/lib/config";
import { robinhood } from "@/lib/chain";

/**
 * Privy handles wallet connection: browser wallets (MetaMask, Rabby, …), WalletConnect, and an
 * embedded wallet for people who sign in with email or a social account. The login methods shown
 * are the ones enabled for this app in the Privy dashboard.
 */
export function PrivyProviders({ children }: { children: React.ReactNode }) {
  return (
    <PrivyProvider
      appId={config.privyAppId}
      config={{
        appearance: {
          theme: "dark",
          accentColor: "#ccff00",
          logo: "/brand/ponsid-wordmark-transparent.png",
          landingHeader: "Connect to PonsID",
          showWalletLoginFirst: true,
          walletChainType: "ethereum-only",
        },
        defaultChain: robinhood,
        supportedChains: [robinhood],
        embeddedWallets: { ethereum: { createOnLogin: "users-without-wallets" } },
      }}
    >
      {children}
    </PrivyProvider>
  );
}
