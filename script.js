const feed = document.getElementById('feed');
const watchingList = document.getElementById('watchingList');
const topCreatorLabel = document.getElementById('topCreator');
const defaultIcon = 'https://picsum.photos/seed/bcms-icon/64';
const defaultBanner = 'https://picsum.photos/seed/bcms-banner/1200/400';
const STORAGE_CURRENT_USER = 'bcms_current_user';

const API_PREFIX = '';

let creators = [];
let displayPosts = [];

const apiRequest = async (path, options = {}) => {
  const response = await fetch(`${API_PREFIX}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    ...options
  });
  if (!response.ok) {
    const message = (await response.json().catch(() => null))?.message || 'Could not reach the server.';
    throw new Error(message);
  }
  if (response.status === 204) return null;
  return response.json();
};

const refreshData = async () => {
  const [remoteCreators, remotePosts] = await Promise.all([
    apiRequest('/api/creators'),
    apiRequest('/api/posts')
  ]);
  creators = remoteCreators;
  displayPosts = remotePosts;
};

const syncUI = () => {
  updateCreatorDatalist();
  populateAdminCreatorOptions(currentUser?.id);
  renderWatching();
  updateChannelSummary();
  updateCreatorInput();
  if (adminPanel) adminPanel.style.display = currentUser?.isAdmin ? 'flex' : 'none';
  setViewMode(currentView);
};

const persistCurrentUserId = (userId) => {
  try {
    if (userId) {
      localStorage.setItem(STORAGE_CURRENT_USER, userId);
    } else {
      localStorage.removeItem(STORAGE_CURRENT_USER);
    }
  } catch (error) {
    // ignore
  }
};

let currentUser = null;
let channelViewId = null;
let searchQuery = '';
let latestBestMatch = null;
let recordedVideoUrl = '';
let mediaRecorder = null;
let recordingStream = null;
let recordedChunks = [];
let currentView = 'shorts';

const formatCount = (count) => {
  if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`;
  return `${count}`;
};

const getCreatorById = (id) => creators.find((creator) => creator.id === id);
const getCreatorByName = (name) =>
  creators.find((creator) => creator.name.toLowerCase() === name.trim().toLowerCase());

const updateCreatorDatalist = () => {
  if (!creatorOptions) return;
  creatorOptions.innerHTML = '';
  creators.forEach((creator) => {
    const option = document.createElement('option');
    option.value = creator.name;
    creatorOptions.appendChild(option);
  });
};

const showAuthMessage = (message, isError = false) => {
  if (!authMessage) return;
  authMessage.textContent = message;
  authMessage.style.color = isError ? '#ff8f9f' : '#7cf3ff';
};

const showAuthShield = (active) => {
  if (!authShield) return;
  document.body.classList.toggle('locked', active);
  authShield.classList.toggle('hidden', !active);
};

const updateCreatorInput = () => {
  if (!creatorInput) return;
  if (currentUser) {
    creatorInput.value = currentUser.name;
    creatorInput.readOnly = true;
    creatorInput.classList.add('readonly');
  } else {
    creatorInput.value = '';
    creatorInput.readOnly = false;
    creatorInput.classList.remove('readonly');
  }
};

const updateChannelSummary = () => {
  if (currentIcon) {
    currentIcon.src = currentUser?.iconUrl || defaultIcon;
  }
  if (currentUserName) {
    currentUserName.textContent = currentUser ? currentUser.name : 'Not signed in';
  }
  if (currentUserBadge) {
    currentUserBadge.textContent = currentUser ? `Signed in as ${currentUser.name}` : '';
  }
  if (currentUserNote) {
    currentUserNote.textContent = currentUser ? 'BCMS MEDIA>LOL is yours to customize.' : 'Login to manage BCMS MEDIA>LOL';
  }
  if (channelBanner) {
     const bannerUrl = currentUser?.bannerUrl || defaultBanner;
     channelBanner.style.background = `linear-gradient(135deg, rgba(0,0,0,0.6), rgba(7,7,13,0.85)), url('${bannerUrl}')`;
     channelBanner.style.backgroundSize = 'cover';
     channelBanner.style.backgroundPosition = 'center';
  }
  if (bannerTitle) {
    bannerTitle.textContent = 'BCMS MEDIA>LOL';
  }
};

const findBestMatch = (query) => {
  if (!query) return null;
  const lowered = query.toLowerCase();
  return creators.find((creator) => creator.name.toLowerCase().includes(lowered));
};

const setChannelView = (creatorId) => {
  channelViewId = creatorId;
  updateSearchDetail();
  renderFeed();
};

const clearChannelView = () => {
  channelViewId = null;
  searchQuery = '';
  if (searchInput) searchInput.value = '';
  updateSearchDetail();
  renderFeed();
};

const removePostById = async (postId) => {
  try {
    await apiRequest(`/api/posts/${postId}`, { method: 'DELETE' });
    showAuthMessage('Short deleted from the feed.', false);
    await refreshData();
    syncUI();
  } catch (error) {
    showAuthMessage(error.message, true);
  }
};

const deleteChannelById = async (creatorId, options = {}) => {
  const { initiatedByAdmin = false, suppressMessage = false } = options;
  try {
    await apiRequest(`/api/creators/${creatorId}`, { method: 'DELETE' });
    await refreshData();
    syncUI();
    if (currentUser?.id === creatorId) {
      const message = initiatedByAdmin
        ? 'Your channel was deleted by an admin.'
        : 'Your channel has been deleted.';
      handleLogout(message);
      return;
    }
    if (!suppressMessage) {
      showAuthMessage('Channel deleted.', false);
    }
  } catch (error) {
    showAuthMessage(error.message, true);
  }
};

const updateSearchDetail = () => {
  if (!searchDescription || !viewChannelPostsButton || !clearChannelViewButton) return;
  if (channelViewId) {
    const creator = getCreatorById(channelViewId);
    if (creator) {
      searchDescription.textContent = `Viewing every short posted by ${creator.name}.`;
      clearChannelViewButton.hidden = false;
      viewChannelPostsButton.hidden = true;
      return;
    }
  }

  latestBestMatch = findBestMatch(searchQuery);
  if (latestBestMatch) {
    searchDescription.textContent = `Search results suggest ${latestBestMatch.name}. View their channel to see everything.`;
    viewChannelPostsButton.hidden = false;
  } else if (searchQuery) {
    searchDescription.textContent = `Showing results for "${searchQuery}".`;
    viewChannelPostsButton.hidden = true;
  } else {
    searchDescription.textContent = 'Discover shorts by title or creator.';
    viewChannelPostsButton.hidden = true;
  }
  clearChannelViewButton.hidden = true;
};

const updateViewToggle = () => {
  if (shortsToggle) {
    shortsToggle.classList.toggle('active', currentView === 'shorts');
  }
  if (browseButton) {
    browseButton.classList.toggle('active', currentView === 'browse');
  }
};

const setViewMode = (mode) => {
  currentView = mode;
  updateViewToggle();
  if (feed) {
    feed.classList.toggle('grid-view', mode === 'browse');
    feed.classList.toggle('list-view', mode === 'shorts');
  }
  renderFeed();
};

const populateAdminCreatorOptions = (selectedId) => {
  if (!adminCreatorSelect) return;
  adminCreatorSelect.innerHTML = '';
  creators.forEach((creator) => {
    const option = document.createElement('option');
    option.value = creator.id;
    option.textContent = creator.name;
    adminCreatorSelect.appendChild(option);
  });
  if (selectedId && creators.some((creator) => creator.id === selectedId)) {
    adminCreatorSelect.value = selectedId;
  } else {
    adminCreatorSelect.value = creators[0]?.id || '';
  }
  fillAdminInputs();
};

const fillAdminInputs = () => {
  if (!adminCreatorSelect) return;
  const selected = getCreatorById(adminCreatorSelect.value);
  if (!selected) return;
  if (adminSubscribersInput) adminSubscribersInput.value = selected.subscribers;
  if (adminLikesInput) adminLikesInput.value = selected.likes;
  if (adminViewsInput) adminViewsInput.value = selected.views;
  if (adminVerifyButton) {
    adminVerifyButton.textContent = selected.verified ? 'Revoke blue check' : 'Grant blue check';
  }
};

const renderWatching = () => {
  if (!watchingList || !topCreatorLabel) return;
  const sortedCreators = [...creators].sort((a, b) => b.subscribers - a.subscribers);
  watchingList.innerHTML = '';
  const top = sortedCreators[0];
  if (top) {
    topCreatorLabel.textContent = `Top creator · ${top.name} (${formatCount(top.subscribers)} subs)`;
  }
  sortedCreators.slice(0, 5).forEach((creator) => {
    const item = document.createElement('li');
    const nameSpan = document.createElement('span');
    nameSpan.textContent = creator.name;
    if (creator.verified) {
      const badge = document.createElement('span');
      badge.className = 'verified-badge';
      badge.textContent = '✔';
      nameSpan.appendChild(badge);
    }
    const meta = document.createElement('span');
    meta.className = 'creator-meta';
    const subs = document.createElement('span');
    subs.textContent = `${formatCount(creator.subscribers)} subs`;
    const likes = document.createElement('span');
    likes.textContent = `${formatCount(creator.likes)} likes`;
    const views = document.createElement('span');
    views.textContent = `${formatCount(creator.views)} views`;
    meta.append(subs, likes, views);
    item.append(nameSpan, meta);
    watchingList.appendChild(item);
  });
};

const renderFeed = () => {
  if (!feed) return;
  const filter = searchQuery.toLowerCase();
  feed.innerHTML = '';
  let filtered = displayPosts;
  if (channelViewId) {
    filtered = displayPosts.filter((post) => post.creatorId === channelViewId);
  } else if (filter) {
    filtered = displayPosts.filter((post) => {
      const creator = getCreatorById(post.creatorId);
      const matchTitle = post.title.toLowerCase().includes(filter);
      const matchCreator = creator?.name.toLowerCase().includes(filter);
      return matchTitle || matchCreator;
    });
  }
  if (!filtered.length) {
    const emptyState = document.createElement('p');
    emptyState.textContent = 'No shorts match that creator. Try another search or publish a new one.';
    emptyState.className = 'empty-state';
    feed.appendChild(emptyState);
    return;
  }
  const sortedPosts = [...filtered];
  if (currentView === 'shorts') {
    sortedPosts.sort((a, b) => b.likes - a.likes);
  } else if (currentView === 'browse') {
    sortedPosts.sort((a, b) => displayPosts.indexOf(b) - displayPosts.indexOf(a));
  }
  sortedPosts.forEach((post) => {
    const creator = getCreatorById(post.creatorId);
    const card = document.createElement('article');
    card.className = 'post-card';
    card.classList.add(currentView === 'shorts' ? 'short-card' : 'grid-card');
    if (post.thumbnailUrl) {
      const thumbnail = document.createElement('img');
      thumbnail.src = post.thumbnailUrl;
      thumbnail.alt = `${post.title} thumbnail`;
      thumbnail.className = 'post-thumbnail';
      card.appendChild(thumbnail);
    }
    const video = document.createElement('video');
    video.src = post.videoUrl;
    video.controls = true;
    video.loading = 'lazy';
    video.autoplay = false;
    video.muted = true;
    video.loop = true;
    card.appendChild(video);
    const content = document.createElement('div');
    content.className = 'content';
    const titleRow = document.createElement('h3');
    titleRow.textContent = post.title;
    const duration = document.createElement('small');
    duration.textContent = post.duration;
    titleRow.appendChild(duration);
    const caption = document.createElement('p');
    caption.textContent = post.description;
    const meta = document.createElement('div');
    meta.className = 'post-meta';
    meta.innerHTML = `<span>${formatCount(post.likes)} likes</span><span>${formatCount(post.views)} views</span>`;
    const actions = document.createElement('div');
    actions.className = 'actions';
    const creatorChip = document.createElement('span');
    creatorChip.className = 'pill';
    creatorChip.textContent = `@${creator?.name || 'unknown'}`;
    if (creator?.verified) {
      const badge = document.createElement('span');
      badge.className = 'verified-badge';
      badge.textContent = '✔';
      creatorChip.appendChild(badge);
    }
    const likeButton = document.createElement('button');
    likeButton.textContent = `❤️ ${formatCount(post.likes)}`;
    likeButton.className = 'like-button secondary';
    likeButton.addEventListener('click', () => {
      post.likes += 1;
      likeButton.textContent = `❤️ ${formatCount(post.likes)}`;
      renderWatching();
      renderFeed();
    });
    const subscribeButton = document.createElement('button');
    subscribeButton.className = 'subscribe-button secondary';
    const updateSubscribeLabel = () => {
      const isSubscribed = currentUser?.subscriptions?.includes(creator?.id);
      subscribeButton.textContent = isSubscribed ? 'Unsubscribe' : 'Subscribe +1';
    };
    subscribeButton.addEventListener('click', () => {
      if (!currentUser) {
        showAuthMessage('Log in to subscribe to creators.', true);
        return;
      }
      if (!creator) return;
      if (creator.id === currentUser.id) {
        showAuthMessage('You cannot subscribe to yourself.', true);
        return;
      }
      const isSubscribed = currentUser.subscriptions.includes(creator.id);
      if (isSubscribed) {
        creator.subscribers = Math.max(0, creator.subscribers - 1);
        currentUser.subscriptions = currentUser.subscriptions.filter((id) => id !== creator.id);
        showAuthMessage(`Unsubscribed from ${creator.name}.`, false);
      } else {
        creator.subscribers += 1;
        currentUser.subscriptions.push(creator.id);
        showAuthMessage(`You subscribed to ${creator.name}.`, false);
      }
      updateSubscribeLabel();
      renderWatching();
      renderFeed();
    });
    updateSubscribeLabel();
    actions.append(creatorChip, likeButton, subscribeButton);
    if (currentUser && (currentUser.id === post.creatorId || currentUser.isAdmin)) {
      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.textContent = 'Delete video';
      deleteButton.className = 'secondary danger';
      deleteButton.addEventListener('click', () => removePostById(post.id));
      actions.append(deleteButton);
    }
    content.append(titleRow, caption, meta, actions);
    card.appendChild(content);
    feed.appendChild(card);
  });
};

const loginAs = (creator, options = {}) => {
  const { suppressMessage = false } = options;
  currentUser = creator;
  bannerSubtitle.textContent = `Channel manager · ${creator.name}`;
  updateCreatorInput();
  updateChannelSummary();
  if (!suppressMessage) {
    showAuthMessage(`Welcome, ${creator.name}!`, false);
  }
  showAuthShield(false);
  if (adminPanel) adminPanel.style.display = creator.isAdmin ? 'flex' : 'none';
  populateAdminCreatorOptions(currentUser.id);
  persistCurrentUserId(creator.id);
  renderWatching();
  setViewMode(currentView);
};

const resetRecording = () => {
  recordedVideoUrl = '';
  if (recordPreview) {
    recordPreview.hidden = true;
    recordPreview.src = '';
  }
  if (recordStatus) recordStatus.textContent = 'idle';
  if (recordButton) recordButton.textContent = 'Record screen + mic';
};

const stopRecording = () => {
  if (!mediaRecorder) return;
  if (recordStatus) recordStatus.textContent = 'finalizing clip…';
  mediaRecorder.stop();
};

const startRecording = async () => {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    showAuthMessage('Screen recording is not available on this device.', true);
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    recordingStream = stream;
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(stream);
    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size) recordedChunks.push(event.data);
    };
    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks, { type: 'video/webm' });
      recordedVideoUrl = URL.createObjectURL(blob);
      if (recordPreview) {
        recordPreview.src = recordedVideoUrl;
        recordPreview.hidden = false;
      }
      if (recordStatus) recordStatus.textContent = 'record ready';
      if (recordButton) recordButton.textContent = 'Record screen + mic';
      recordingStream?.getTracks().forEach((track) => track.stop());
      recordingStream = null;
      mediaRecorder = null;
    };
    mediaRecorder.start();
    if (recordStatus) recordStatus.textContent = 'recording…';
    if (recordButton) recordButton.textContent = 'Stop recording';
  } catch (error) {
    showAuthMessage('Screen recording permission denied.', true);
    if (recordStatus) recordStatus.textContent = 'idle';
    if (recordButton) recordButton.textContent = 'Record screen + mic';
  }
};

recordButton?.addEventListener('click', () => {
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    stopRecording();
  } else {
    startRecording();
  }
});

authShieldFocus?.addEventListener('click', () => {
  authPanel?.scrollIntoView({ behavior: 'smooth' });
  loginForm?.querySelector('input')?.focus();
});

signupForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  const nameInput = document.getElementById('signupName');
  const passwordInput = document.getElementById('signupPassword');
  const name = nameInput.value.trim();
  const password = passwordInput.value;
  if (!name || !password) {
    showAuthMessage('Complete both fields to create a channel.', true);
    return;
  }
  if (getCreatorByName(name)) {
    showAuthMessage('That name is already taken. Pick another handle.', true);
    return;
  }
  const id = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`;
  const newCreator = {
    id,
    name,
    password,
    subscribers: 0,
    likes: 0,
    views: 0,
    verified: false,
    isAdmin: false,
    iconUrl: defaultIcon,
    bannerUrl: defaultBanner,
    subscriptions: []
  };
  creators.push(newCreator);
  persistCreators();
  updateCreatorDatalist();
  loginAs(newCreator);
  signupForm.reset();
});

loginForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  const nameInput = document.getElementById('loginName');
  const passwordInput = document.getElementById('loginPassword');
  const name = nameInput.value.trim();
  const password = passwordInput.value;
  const match = getCreatorByName(name);
  if (!match) {
    showAuthMessage('Creator not found. Double-check the name.', true);
    return;
  }
  if (match.password !== password) {
    showAuthMessage('Incorrect password.', true);
    return;
  }
  loginAs(match);
  loginForm.reset();
});

postForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!currentUser) {
    showAuthMessage('Log in before posting a short.', true);
    showAuthShield(true);
    return;
  }
  const data = new FormData(postForm);
  const title = data.get('title')?.toString().trim();
  const description = data.get('description')?.toString().trim();
  const videoUrlField = data.get('video')?.toString().trim();
  const file = videoFileInput?.files?.[0];
  const thumbnailFile = thumbnailInput?.files?.[0];
  let videoUrl = '';
  if (file) {
    videoUrl = URL.createObjectURL(file);
  } else if (recordedVideoUrl) {
    videoUrl = recordedVideoUrl;
  } else if (videoUrlField) {
    videoUrl = videoUrlField;
  }
  if (!title || !videoUrl) {
    showAuthMessage('Title and video source are required.', true);
    return;
  }
  const newPost = {
    id: `post-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    title,
    creatorId: currentUser.id,
    description: description || 'Fresh short generated in-browser.',
    videoUrl,
    likes: 0,
    views: 0,
    duration: '00:10',
    thumbnailUrl: thumbnailFile ? URL.createObjectURL(thumbnailFile) : undefined
  };
  currentUser.views += 1;
  displayPosts.unshift(newPost);
    persistPosts();
  showAuthMessage('Short published to the feed!', false);
  renderWatching();
  renderFeed();
  postForm.reset();
  if (videoFileInput) videoFileInput.value = '';
  if (thumbnailInput) thumbnailInput.value = '';
  resetRecording();
});

viewChannelPostsButton?.addEventListener('click', () => {
  if (!latestBestMatch) return;
  setChannelView(latestBestMatch.id);
});

clearChannelViewButton?.addEventListener('click', () => {
  clearChannelView();
});

searchInput?.addEventListener('input', () => {
  searchQuery = searchInput.value.trim();
  updateSearchDetail();
  renderFeed();
});

adminCreatorSelect?.addEventListener('change', fillAdminInputs);

adminUpdateStatsButton?.addEventListener('click', () => {
  if (!currentUser?.isAdmin) return;
  const selected = getCreatorById(adminCreatorSelect?.value);
  if (!selected) return;
  selected.subscribers = Number(adminSubscribersInput.value) || 0;
  selected.likes = Number(adminLikesInput.value) || 0;
  selected.views = Number(adminViewsInput.value) || 0;
  adminStatus.textContent = `${selected.name} stats updated.`;
  renderWatching();
  persistCreators();
});

adminVerifyButton?.addEventListener('click', () => {
  if (!currentUser?.isAdmin) return;
  const selected = getCreatorById(adminCreatorSelect?.value);
  if (!selected) return;
  selected.verified = !selected.verified;
  adminVerifyButton.textContent = selected.verified ? 'Revoke blue check' : 'Grant blue check';
  adminStatus.textContent = selected.verified
    ? `${selected.name} is now verified.`
    : `${selected.name} blue check removed.`;
  renderWatching();
  renderFeed();
  persistCreators();
});

adminBoostButton?.addEventListener('click', () => {
  if (!currentUser?.isAdmin) return;
  const sorted = [...creators].sort((a, b) => b.subscribers - a.subscribers);
  if (!sorted.length) return;
  sorted[0].subscribers += 500;
  adminStatus.textContent = `${sorted[0].name} boosted to ${formatCount(sorted[0].subscribers)} subs.`;
  renderWatching();
  persistCreators();
});

adminFeatureButton?.addEventListener('click', () => {
  if (!currentUser?.isAdmin) return;
  if (!displayPosts.length) return;
  const featured = displayPosts.shift();
  displayPosts.push(featured);
  adminStatus.textContent = `${featured.title} was featured last.`;
  renderFeed();
  persistPosts();
});

adminRemoveSubscriberButton?.addEventListener('click', () => {
  if (!currentUser?.isAdmin) return;
  const selected = getCreatorById(adminCreatorSelect?.value);
  if (!selected) return;
  const removeCount = Number(adminRemoveSubsInput.value) || 0;
  selected.subscribers = Math.max(0, selected.subscribers - removeCount);
  adminStatus.textContent = `${removeCount} subscribers removed from ${selected.name}.`;
  renderWatching();
  persistCreators();
});

adminDeleteChannelButton?.addEventListener('click', () => {
  if (!currentUser?.isAdmin) return;
  const selected = getCreatorById(adminCreatorSelect?.value);
  if (!selected) return;
  if (!window.confirm(`Delete ${selected.name}? This removes their channel and shorts.`)) return;
  deleteChannelById(selected.id, { initiatedByAdmin: true });
});

adminPurgeBotsButton?.addEventListener('click', () => {
  if (!currentUser?.isAdmin) return;
  const botCreators = creators.filter((creator) => creator.isBot);
  if (!botCreators.length) {
    showAuthMessage('No bot creators detected.', true);
    return;
  }
  if (!window.confirm('Delete all bot creators and their shorts?')) return;
  botCreators.forEach((creator) => {
    deleteChannelById(creator.id, { initiatedByAdmin: true, suppressMessage: true });
  });
  showAuthMessage('Bot creators removed.', false);
});

const applySettingsUpdates = () => {
  if (!currentUser) {
    showAuthMessage('Sign in before editing channel settings.', true);
    return;
  }
  const newName = settingsNameInput?.value.trim();
  const iconUrl = settingsIconInput?.value.trim();
  const bannerUrl = settingsBannerInput?.value.trim();
  if (newName) {
    const conflict = getCreatorByName(newName);
    if (conflict && conflict.id !== currentUser.id) {
      showAuthMessage('That channel name is already in use.', true);
      return;
    }
    currentUser.name = newName;
    if (creatorInput && currentUser) {
      creatorInput.value = newName;
    }
  }
  if (iconUrl) currentUser.iconUrl = iconUrl;
  if (bannerUrl) currentUser.bannerUrl = bannerUrl;
  updateCreatorDatalist();
  populateAdminCreatorOptions(currentUser?.id);
  updateCreatorInput();
  updateChannelSummary();
  renderWatching();
  renderFeed();
  persistCreators();
  showAuthMessage('Channel settings saved.', false);
  settingsForm?.reset();
};

const handleLogout = (message = 'You have been logged out.') => {
  currentUser = null;
  showAuthShield(true);
  updateCreatorInput();
  updateChannelSummary();
  if (adminPanel) adminPanel.style.display = 'none';
  showAuthMessage(message, false);
  settingsForm?.reset();
};

const restoreSession = () => {
  let storedId = null;
  try {
    storedId = localStorage.getItem(STORAGE_CURRENT_USER);
  } catch (error) {
    return;
  }
  if (!storedId) return;
  const existing = getCreatorById(storedId);
  if (existing) {
    loginAs(existing, { suppressMessage: true });
  } else {
    persistCurrentUserId(null);
  }
};

shortsToggle?.addEventListener('click', () => setViewMode('shorts'));
browseButton?.addEventListener('click', () => setViewMode('browse'));
settingsApplyButton?.addEventListener('click', applySettingsUpdates);
logoutButton?.addEventListener('click', handleLogout);
settingsForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  applySettingsUpdates();
});
deleteChannelButton?.addEventListener('click', () => {
  if (!currentUser) {
    showAuthMessage('Log in to delete your channel.', true);
    return;
  }
  if (!window.confirm('Delete your channel and all its shorts? This cannot be undone.')) return;
  deleteChannelById(currentUser.id);
});
updateCreatorDatalist();
populateAdminCreatorOptions(currentUser?.id);
showAuthShield(true);
renderWatching();
restoreSession();
setViewMode(currentView);
updateChannelSummary();
updateCreatorInput();
if (adminPanel) adminPanel.style.display = 'none';

setInterval(() => {
  refreshData()
    .then(syncUI)
    .catch((error) => showAuthMessage(error.message, true));
}, 3 * 60 * 1000);
