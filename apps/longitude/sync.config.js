// Which of this app's localStorage saves sync, and where its sync button goes.
// See framework/device/bridge.js for the kinds.
export default {
  slot: ':has(> .kicker)',
  at: 'start',
  saves: [
    { name: 'subject', prefix: 'reinvent-it:', kind: 'each' },
  ],
};
