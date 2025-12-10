const express = require('express');
const cors = require('cors');
const fs = require('fs/promises');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 4000;
const DATA_PATH = path.join(__dirname, 'data.json');

const sanitizeCreator = (creator) => {
  const { password, ...rest } = creator;
  return rest;
};

const sanitizePost = (post) => ({ ...post });

const loadData = async () => {
  const payload = await fs.readFile(DATA_PATH, 'utf8');
  return JSON.parse(payload);
};

const saveData = async (data) => {
  await fs.writeFile(DATA_PATH, JSON.stringify(data, null, 2));
};

const ensureUniqueName = (creators, name, ignoreId) =>
  creators.some((creator) => creator.id !== ignoreId && creator.name.trim().toLowerCase() === name.trim().toLowerCase());

const createPostId = () => `post-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

app.get('/api/creators', async (req, res) => {
  const data = await loadData();
  res.json(data.creators.map(sanitizeCreator));
});

app.get('/api/posts', async (req, res) => {
  const data = await loadData();
  res.json(data.posts);
});

app.post('/api/login', async (req, res) => {
  const { name, password } = req.body;
  if (!name || !password) {
    return res.status(400).json({ message: 'Name and password required.' });
  }
  const data = await loadData();
  const match = data.creators.find((creator) => creator.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (!match || match.password !== password) {
    return res.status(401).json({ message: 'Invalid credentials.' });
  }
  res.json(sanitizeCreator(match));
});

app.post('/api/signup', async (req, res) => {
  const { name, password } = req.body;
  if (!name || !password) {
    return res.status(400).json({ message: 'Name and password required.' });
  }
  const data = await loadData();
  if (ensureUniqueName(data.creators, name)) {
    return res.status(409).json({ message: 'That name is already taken.' });
  }
  const newCreator = {
    id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`,
    name,
    password,
    subscribers: 0,
    likes: 0,
    views: 0,
    verified: false,
    isAdmin: false,
    isBot: false,
    iconUrl: 'https://picsum.photos/seed/bcms-icon/64',
    bannerUrl: 'https://picsum.photos/seed/bcms-banner/1200/400',
    subscriptions: []
  };
  data.creators.push(newCreator);
  await saveData(data);
  res.json(sanitizeCreator(newCreator));
});

app.post('/api/posts', async (req, res) => {
  const { creatorId, title, description, videoUrl, duration, thumbnailUrl } = req.body;
  if (!creatorId || !title || !videoUrl) {
    return res.status(400).json({ message: 'Creator, title, and video are required.' });
  }
  const data = await loadData();
  const creator = data.creators.find((c) => c.id === creatorId);
  if (!creator) {
    return res.status(404).json({ message: 'Creator not found.' });
  }
  const newPost = {
    id: createPostId(),
    title,
    creatorId,
    description: description || 'Fresh short generated in-browser.',
    videoUrl,
    duration: duration || '00:10',
    thumbnailUrl,
    likes: 0,
    views: 0
  };
  data.posts.unshift(newPost);
  creator.views += 1;
  await saveData(data);
  res.json(sanitizePost(newPost));
});

app.delete('/api/posts/:id', async (req, res) => {
  const { id } = req.params;
  const data = await loadData();
  const index = data.posts.findIndex((post) => post.id === id);
  if (index === -1) {
    return res.status(404).json({ message: 'Post not found.' });
  }
  data.posts.splice(index, 1);
  await saveData(data);
  res.json({ deletedId: id });
});

app.patch('/api/creators/:id', async (req, res) => {
  const { id } = req.params;
  const updates = req.body;
  const data = await loadData();
  const creator = data.creators.find((entry) => entry.id === id);
  if (!creator) {
    return res.status(404).json({ message: 'Creator not found.' });
  }
  if (updates.name && ensureUniqueName(data.creators, updates.name, id)) {
    return res.status(409).json({ message: 'That channel name is already taken.' });
  }
  Object.entries(updates).forEach(([key, value]) => {
    if (key in creator && key !== 'password') {
      creator[key] = value;
    }
  });
  await saveData(data);
  res.json(sanitizeCreator(creator));
});

app.delete('/api/creators/:id', async (req, res) => {
  const { id } = req.params;
  const data = await loadData();
  const index = data.creators.findIndex((creator) => creator.id === id);
  if (index === -1) {
    return res.status(404).json({ message: 'Creator not found.' });
  }
  data.creators.splice(index, 1);
  data.posts = data.posts.filter((post) => post.creatorId !== id);
  data.creators.forEach((creator) => {
    creator.subscriptions = creator.subscriptions.filter((subId) => subId !== id);
  });
  await saveData(data);
  res.json({ deletedId: id });
});

app.post('/api/creators/purge-bots', async (req, res) => {
  const data = await loadData();
  const bots = data.creators.filter((creator) => creator.isBot);
  if (!bots.length) {
    return res.json({ purged: 0 });
  }
  const botIds = new Set(bots.map((creator) => creator.id));
  data.creators = data.creators.filter((creator) => !botIds.has(creator.id));
  data.posts = data.posts.filter((post) => !botIds.has(post.creatorId));
  data.creators.forEach((creator) => {
    creator.subscriptions = creator.subscriptions.filter((subId) => !botIds.has(subId));
  });
  await saveData(data);
  res.json({ purged: bots.length });
});

app.post('/api/posts/feature', async (req, res) => {
  const data = await loadData();
  if (!data.posts.length) {
    return res.status(400).json({ message: 'No posts available.' });
  }
  const featured = data.posts.shift();
  data.posts.push(featured);
  await saveData(data);
  res.json({ featuredId: featured.id });
});

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ message: 'API endpoint not found.' });
  }
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Media server listening on http://localhost:${PORT}`);
});
