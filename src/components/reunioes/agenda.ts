import type { Topic } from './room';

export function groupAgenda(topics: Topic[]) {
  const groups: Record<Topic['state'], { topic: Topic; number: number }[]> = {
    open: [],
    discussed: [],
    later: [],
  };
  topics.forEach((topic, index) => {
    groups[topic.state].push({ topic, number: index + 1 });
  });
  return groups;
}
