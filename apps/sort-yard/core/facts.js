// Where these methods run in real systems. Each line was checked against the
// linked source in December 2026. Lines with no link are plain advice or a book.

export const FACTS = {
  java: { who: 'Java', text: 'Arrays.sort uses a dual-pivot quicksort for numbers, and an adaptation of Timsort, which is stable, for objects.', src: 'Oracle Java 21 docs', url: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Arrays.html' },
  python: { who: 'Python', text: 'CPython sorts lists with Timsort. Since 3.11 it uses the Powersort rule to decide which sorted stretches to merge next.', src: 'Powersort, Wikipedia', url: 'https://en.wikipedia.org/wiki/Powersort' },
  v8: { who: 'Chrome', text: 'V8, the JavaScript engine in Chrome, replaced quicksort with Timsort in V8 7.0 (Chrome 70) so that Array.sort is stable.', src: 'v8.dev', url: 'https://v8.dev/blog/array-sort' },
  timsort: { who: 'A bug found by proof', text: 'In 2015, researchers trying to prove Java’s Timsort correct found a bug that could crash it, fixed it and verified the fix. This yard’s Timsort merges by the fixed rule.', src: 'CWI, de Gouw and others', url: 'https://ir.cwi.nl/pub/23709' },
  cpp: { who: 'C++', text: 'GNU’s std::sort is introsort: quicksort, insertion sort below 16 items, and heapsort if the splitting goes deeper than twice log n.', src: 'Introsort, Wikipedia', url: 'https://en.wikipedia.org/wiki/Introsort' },
  go: { who: 'Go', text: 'Go 1.19 rewrote its sort package around pattern-defeating quicksort.', src: 'Go 1.19 release notes', url: 'https://go.dev/doc/go1.19' },
  postgres: { who: 'PostgreSQL', text: 'In its current source code, sorts that fit in memory use quicksort or radix sort. Bigger ones are written out as sorted runs and combined by a balanced k-way merge.', src: 'tuplesort.c', url: 'https://doxygen.postgresql.org/tuplesort_8c_source.html' },
  topn: { who: 'PostgreSQL', text: 'For a query that wants only the first N rows, it can switch to a bounded heapsort that holds just the N it needs.', src: 'tuplesort.c', url: 'https://doxygen.postgresql.org/tuplesort_8c_source.html' },
  rocksdb: { who: 'RocksDB', text: 'This storage engine from Meta tidies its files by “compaction”, which merges sorted runs into bigger sorted runs.', src: 'RocksDB wiki', url: 'https://github.com/meta/rocksdb/wiki/Compaction' },
  nvidia: { who: 'NVIDIA', text: 'The CUB library for NVIDIA graphics processors includes a stable radix sort.', src: 'CUB docs', url: 'https://nvidia.github.io/cccl/cub/api/structcub_1_1DeviceRadixSort.html' },
  cards: { who: 'Punched cards', text: 'Operators of card sorting machines sorted a deck one column at a time, starting with the least significant column.', src: 'Punched card sorter, Wikipedia', url: 'https://en.wikipedia.org/wiki/Punched_card_sorter' },
  writes: { who: 'In practice', text: 'Selection and cycle sort matter as ideas about how few moves are needed. The language libraries in these notes do not use them as their main sort.' },
  bubble: { who: 'In practice', text: 'None of the libraries in these notes uses bubble sort. Insertion sort, its better cousin, finishes short stretches inside many of them.' },
  knuth: { who: 'The book', text: 'Sorting with the fewest comparisons, including this method, is in Donald Knuth, The Art of Computer Programming, volume 3, section 5.3.' },
};
