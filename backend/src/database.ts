import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";

// Prisma can fan out relation reads on a single transaction. pg requires
// sequential operations on that client. Independent pool clients stay parallel.
class TransactionPool extends PrismaPg {
  override async connect() {
    const driver = await super.connect();
    const begin = driver.startTransaction.bind(driver);
    driver.startTransaction = async (level) => {
      const tx = await begin(level);
      let tail = Promise.resolve();
      function queue<T>(work: () => Promise<T>) {
        const result = tail.then(work);
        tail = result.then(
          () => undefined,
          () => undefined,
        );
        return result;
      }
      const read = tx.queryRaw.bind(tx);
      const write = tx.executeRaw.bind(tx);
      tx.queryRaw = (q) => queue(() => read(q));
      tx.executeRaw = (q) => queue(() => write(q));
      return tx;
    };
    return driver;
  }
}

export function connectDatabase(connectionString: string) {
  return new PrismaClient({
    adapter: new TransactionPool({
      connectionString,
      // The adapter normalizes timestamptz results as UTC. Request UTC from
      // PostgreSQL so database-generated and MQTT instants share a clock.
      options: "-c timezone=UTC",
      connectionTimeoutMillis: 8000,
      query_timeout: 30000,
    }),
  });
}

export async function databaseHealthy(db: PrismaClient) {
  try {
    const rows = await db.$queryRaw<
      Array<{ value: number }>
    >`SELECT 1 AS value`;
    return rows[0]?.value === 1;
  } catch {
    return false;
  }
}
