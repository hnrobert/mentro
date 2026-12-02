import { Column, Entity, Index, PrimaryColumn } from "typeorm";

/** An account's recent searches — what the search box offers before
 *  anything is typed. One row per distinct query: searching it again
 *  moves it back to the top. */
@Entity({ name: "search_history" })
@Index("uq_search_history_user_query", ["userId", "query"], { unique: true })
@Index("idx_search_history_user_time", ["userId", "searchedAt"])
export class SearchHistory {
  @PrimaryColumn({
    type: "text",
    primaryKeyConstraintName: "pk_search_history",
  })
  id!: string; // ULID

  @Column({ name: "user_id", type: "text", nullable: false })
  userId!: string;

  @Column({ type: "text", nullable: false })
  query!: string;

  /** When it was last searched, in ms since the epoch. */
  @Column({ name: "searched_at", type: "integer", nullable: false })
  searchedAt!: number;
}
