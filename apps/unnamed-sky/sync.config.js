// Which of this app's localStorage saves sync, and where its sync button goes.
// See framework/device/bridge.js for the kinds.
export default {
  slot: '#top > div:first-child',
  saves: [
    { name: 'progress', key: 'unnamed-sky.v1', kind: 'fields' },
  ],
};
