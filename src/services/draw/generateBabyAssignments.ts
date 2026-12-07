import { randomInt } from "node:crypto";

export type BabyReceiver = { id: string; familyIslandId: string };
export type BabyGiver = { id: string; familyIslandId: string };
export type BabyAssignment = { giverId: string; receiverId: string };

type Edge = { to: number; reverse: number; capacity: number; originalCapacity: number };

function shuffle<T>(values: T[]) {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = randomInt(index + 1);
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled;
}

function addEdge(graph: Edge[][], from: number, to: number, capacity: number) {
  const forward = { to, reverse: graph[to].length, capacity, originalCapacity: capacity };
  const reverse = { to: from, reverse: graph[from].length, capacity: 0, originalCapacity: 0 };
  graph[from].push(forward);
  graph[to].push(reverse);
  return forward;
}

function maxFlow(graph: Edge[][], source: number, sink: number) {
  let flow = 0;
  while (true) {
    const level = Array(graph.length).fill(-1);
    level[source] = 0;
    const queue = [source];
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const node = queue[cursor];
      for (const edge of graph[node]) {
        if (edge.capacity > 0 && level[edge.to] === -1) {
          level[edge.to] = level[node] + 1;
          queue.push(edge.to);
        }
      }
    }
    if (level[sink] === -1) return flow;
    const cursor = Array(graph.length).fill(0);
    const send = (node: number, amount: number): number => {
      if (node === sink) return amount;
      while (cursor[node] < graph[node].length) {
        const edge = graph[node][cursor[node]];
        if (edge.capacity > 0 && level[edge.to] === level[node] + 1) {
          const sent = send(edge.to, Math.min(amount, edge.capacity));
          if (sent > 0) {
            edge.capacity -= sent;
            graph[edge.to][edge.reverse].capacity += sent;
            return sent;
          }
        }
        cursor[node] += 1;
      }
      return 0;
    };
    while (true) {
      const sent = send(source, Number.MAX_SAFE_INTEGER);
      if (!sent) break;
      flow += sent;
    }
  }
}

export function generateBabyAssignments(babies: BabyReceiver[], givers: BabyGiver[]):
  { ok: true; assignments: BabyAssignment[] } | { ok: false; message: string } {
  if (!babies.length) return { ok: true, assignments: [] };
  if (babies.length > 500 || givers.length > 500 || new Set(babies.map(({ id }) => id)).size !== babies.length
    || new Set(givers.map(({ id }) => id)).size !== givers.length) {
    return { ok: false, message: "La configuración de participantes activos no es válida." };
  }
  if (givers.length !== babies.length * 2) {
    return { ok: false, message: "El número de adultos seleccionados debe ser exactamente dos por cada bebé activo." };
  }
  babies = shuffle(babies);
  givers = shuffle(givers);
  const source = 0;
  const giverOffset = 1;
  const islandOffset = giverOffset + givers.length;
  const islands = [...new Set(givers.map(({ familyIslandId }) => familyIslandId))];
  const babyOffset = islandOffset + islands.length;
  const sink = babyOffset + babies.length;
  const graph: Edge[][] = Array.from({ length: sink + 1 }, () => []);
  const islandIndex = new Map(islands.map((islandId, index) => [islandId, islandOffset + index]));
  const babyIndex = new Map(babies.map((baby, index) => [baby.id, babyOffset + index]));
  const giverEdges: Array<{ giver: BabyGiver; edge: Edge }> = [];
  for (const [index, giver] of givers.entries()) {
    const giverNode = giverOffset + index;
    addEdge(graph, source, giverNode, 1);
    giverEdges.push({ giver, edge: addEdge(graph, giverNode, islandIndex.get(giver.familyIslandId)!, 1) });
  }
  const islandBabyEdges: Array<{ islandId: string; baby: BabyReceiver; edge: Edge }> = [];
  for (const islandId of islands) {
    for (const baby of babies) {
      if (islandId === baby.familyIslandId) continue;
      islandBabyEdges.push({
        islandId,
        baby,
        edge: addEdge(graph, islandIndex.get(islandId)!, babyIndex.get(baby.id)!, 1)
      });
    }
  }
  for (const baby of babies) addEdge(graph, babyIndex.get(baby.id)!, sink, 2);
  if (maxFlow(graph, source, sink) !== babies.length * 2) {
    return { ok: false, message: "No existe una asignación válida de dos personas de núcleos distintos para cada bebé." };
  }
  const assignedByIsland = new Map<string, BabyGiver[]>();
  for (const { giver, edge } of giverEdges) {
    if (edge.capacity === 0) assignedByIsland.set(giver.familyIslandId, [...(assignedByIsland.get(giver.familyIslandId) ?? []), giver]);
  }
  const assignments: BabyAssignment[] = [];
  for (const { islandId, baby, edge } of islandBabyEdges) {
    if (edge.capacity !== 0) continue;
    const giver = assignedByIsland.get(islandId)?.pop();
    if (!giver) return { ok: false, message: "No existe una asignación válida de dos personas de núcleos distintos para cada bebé." };
    assignments.push({ giverId: giver.id, receiverId: baby.id });
  }
  return { ok: true, assignments };
}
