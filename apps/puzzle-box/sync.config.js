// Which of this app's localStorage saves sync, and where its sync button goes.
// See framework/device/bridge.js for the kinds.

// The sample names and the sample box stay on the phone they were made on.
const sample = (id) => id === 'me' || id === 'friend';
const shape = { people: {}, boxes: {}, meta: {} };

export default {
  slot: 'header.bar',
  saves: [
    { name: 'save', key: 'puzzle-box', kind: 'tables', ignore: ['meta'], shape,
      skip: (table, id, record) => (table === 'people' ? sample(id) : sample(record.to)) },
    // Which of the two people this phone belongs to is never synced.
    { name: 'meta', key: 'puzzle-box', kind: 'fields', at: 'meta', ignore: ['pb-me', 'pb-draft'], shape },
  ],
};
