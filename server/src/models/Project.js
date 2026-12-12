const mongoose = require('mongoose');

const projectSchema = new mongoose.Schema(
  {
    // Every query is scoped to the logged-in user ("my projects"), so this is indexed.
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Project owner is required'],
      index: true,
    },
    // trim so "api" and "api " can't sneak past the unique index as two projects.
    name: {
      type: String,
      required: [true, 'Project name is required'],
      trim: true,
      maxlength: [100, 'Project name must be at most 100 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Description must be at most 1000 characters'],
    },
    // Optional, but if given it must be a web link: blocks javascript:, file: etc.
    // from ever being rendered as a clickable href in the client.
    repoUrl: {
      type: String,
      trim: true,
      maxlength: [2048, 'Repository URL must be at most 2048 characters'],
      match: [/^https?:\/\/\S+$/i, 'Repository URL must start with http:// or https://'],
    },
  },
  // createdAt / updatedAt come for free and are used for sorting the project list.
  { timestamps: true }
);

// One user can't have two projects with the same name; different users can.
// A duplicate insert raises code 11000, which errorHandler turns into a 409.
projectSchema.index({ user: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Project', projectSchema);
