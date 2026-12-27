// Which of this app's localStorage saves sync, and where its sync button goes.
// See framework/device/bridge.js for the kinds.
export default {
  slot: 'header:has(> .briefing)',
  saves: [
    { name: 'progress', key: 'detective.v2', kind: 'fields' },
  ],
};
