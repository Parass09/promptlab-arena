import mongoose, { Schema, type Document } from 'mongoose';
import type { UserDTO } from '@promptlab/shared';

export interface UserDocument extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: 'admin' | 'member';
  createdAt: Date;
  updatedAt: Date;
  toDTO(): UserDTO;
}

const userSchema = new Schema<UserDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'member'], default: 'member' },
  },
  { timestamps: true },
);

userSchema.index({ createdAt: -1 });

userSchema.methods.toDTO = function toDTO(): UserDTO {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    role: this.role,
    createdAt: this.createdAt.toISOString(),
  };
};

export const UserModel = mongoose.model<UserDocument>('User', userSchema);
