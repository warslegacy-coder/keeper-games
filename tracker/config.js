/* Site configuration. Change defaultTheme to "neutral" for a plain Elysium-style tracker
 * (no mascot). Any visitor can also override it with ?theme=neutral, ?theme=plain, or ?theme=keeper. */
window.TRACKER_CONFIG = {
  defaultTheme: "keeper",
  showThemeSwitch: true, // set false to hide the theme switch link in the footer
  sourceUrl: "", // link to the public repo once there is one
  docs: {
    elysiumBridge: "https://elysium.kinetiq.xyz/docs/bridging-hyperevm-tokens-to-elysium",
    triportBridge: "https://triport.io/docs/elysium/bridge",
    arbitrumWithdrawals: "https://docs.arbitrum.io/how-arbitrum-works/deep-dives/l2-to-l1-messaging",
    arbitrumBold: "https://docs.arbitrum.io/how-arbitrum-works/bold/gentle-introduction",
  },
};
