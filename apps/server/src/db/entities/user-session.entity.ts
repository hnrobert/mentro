import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "user_sessions" })
@Index("idx_user_sessions_user", ["userId"])
@Index("idx_user_sessions_expires", ["expiresAt"])
@Index("idx_user_sessions_parent", ["parentId"])
export class UserSession {
  @PrimaryColumn({ type: "text", primaryKeyConstraintName: "pk_user_sessions" })
  id!: string; // ULID

  @Column({ name: "user_id", type: "text", nullable: false })
  userId!: string;

  @Column({ name: "refresh_hash", type: "text", nullable: false })
  refreshHash!: string; // sha256 of the refresh token

  /** The session whose token was exchanged for this one. Following the
   *  links from any session reaches its successors; a sign-in starts a
   *  chain (null). Null as well on sessions that predate the link. */
  @Column({ name: "parent_id", type: "text", nullable: true })
  parentId!: string | null;

  @Column({
    name: "created_at",
    type: "datetime",
    default: () => "CURRENT_TIMESTAMP",
  })
  createdAt!: Date;

  @Column({ name: "expires_at", type: "datetime", nullable: false })
  expiresAt!: Date;

  @Column({ name: "revoked_at", type: "datetime", nullable: true })
  revokedAt!: Date | null;
}
