// Which of this app's localStorage saves sync, and where its sync button goes.
// See framework/device/bridge.js for the kinds.
export default {
  slot: 'header.top',
  saves: [
    { name: 'save', key: 'sailing-school', kind: 'tables', shape: { results: {}, courses: {} } },
  ],
};
