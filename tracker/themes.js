/* Copy + mascot per theme. Colours, fonts and radii live in styles.css under [data-theme="..."].
 * The tracker logic never depends on any of this. */
window.TRACKER_THEMES = {
  neutral: {
    id: "neutral",
    mascot: null,
    tagline: "Check an Elysium → HyperEVM withdrawal and see exactly where it is and when it can be claimed.",
    lines: {
      waiting: "This withdrawal is covered by a checkpoint and is in its challenge period.",
      waiting_projected: "This withdrawal is waiting for the next checkpoint to be posted to HyperEVM.",
      confirming: "The challenge period is over. Waiting on Elysium's validator to confirm the checkpoint.",
      ready: "This withdrawal is ready to claim on HyperEVM.",
      claimed: "This withdrawal has already been claimed.",
      not_found: "No transaction with this hash was found on Elysium. Check the hash, or try again if it was just sent.",
      not_withdrawal: "This transaction exists but isn't a withdrawal to HyperEVM.",
      failed: "This transaction failed on Elysium, so there is nothing to claim.",
      none: "No withdrawals to HyperEVM were found for this address.",
      loading: "Reading Elysium and HyperEVM…",
      error: "Couldn't read the live chain data right now, so no estimate is shown. Please try again.",
    },
  },
  keeper: {
    id: "keeper",
    mascot: { src: "keeper-logo.webp", alt: "Keeper, a grey tabby guard cat in a cap and cape, mascot of this tool" },
    tagline: "Check an Elysium → HyperEVM withdrawal and see where it is and when it can be claimed. Keeper is watching the gate.",
    lines: {
      waiting: "Your withdrawal is in the challenge period. I'm watching it. Patience, fren.",
      waiting_projected: "Your withdrawal is in line for the next checkpoint. It's fine, I'm watching it.",
      confirming: "The timer's done. Now we wait for Elysium's validator to stamp the checkpoint.",
      ready: "It's ready! Go claim your coins on HyperEVM, fren.",
      claimed: "Already claimed. This one made it home safe.",
      not_found: "I can't find that transaction on Elysium. Double-check the hash, or try again if it was just sent.",
      not_withdrawal: "That transaction exists, but it isn't a withdrawal to HyperEVM. Nothing for me to guard.",
      failed: "That transaction failed on Elysium, so there's nothing to claim.",
      none: "No withdrawals to HyperEVM found for this address.",
      loading: "Keeper is checking the gate…",
      error: "Keeper tripped over a cable: the network didn't answer, so no guess. Try again in a minute.",
    },
  },
};
