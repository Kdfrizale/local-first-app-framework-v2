// Which of this app's localStorage saves sync, and where its sync button goes.
// See framework/device/bridge.js for the kinds.
export default {
  slot: '.bar:has(> .title:empty)',
  saves: [
    { name: 'run', key: 'numbergame.save', kind: 'whole' },
    { name: 'profile', key: 'numbergame.profile', kind: 'fields' },
  ],
};
