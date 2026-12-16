define(['jquery', 'animation', 'sprites', '../../shared/js/woodland-folk'], function ($, Animation, sprites, WoodlandFolk) {

	const groundAnchorWorkers = new WeakMap();
	let nextGroundAnchorRequestId = 0;

	function applyGroundOffset(sprite, offset) {
		sprite.groundOffsetY = offset;
		if (sprite.whiteSprite) sprite.whiteSprite.groundOffsetY = offset;
		if (sprite.silhouetteSprite) sprite.silhouetteSprite.groundOffsetY = offset;
	}

	function groundAnchorRegistry(worker) {
		let registry = groundAnchorWorkers.get(worker);
		if (registry) return registry;
		registry = new Map();
		groundAnchorWorkers.set(worker, registry);
		worker.addEventListener('message', event => {
			const message = event.data;
			if (message?.type !== 'spriteGroundAnchor') return;
			const registration = registry.get(message.spriteName);
			if (!registration || registration.requestId !== message.requestId || registration.src !== message.src) return;
			if (registration.groundOffsetY === undefined) {
				const minimum = Math.min(0, 16 - registration.offsetY - registration.height);
				registration.groundOffsetY = Number.isInteger(message.groundOffsetY) && message.groundOffsetY >= minimum && message.groundOffsetY <= 0
					? message.groundOffsetY : 0;
				for (const sprite of registration.instances) applyGroundOffset(sprite, registration.groundOffsetY);
				registration.instances.clear();
			}
			worker.postMessage({type: 'spriteGroundAnchorApplied', requestId: registration.requestId,
				spriteName: message.spriteName, src: registration.src});
		});
		return registry;
	}

	function registerGroundAnchor(sprite, message) {
		const registry = groundAnchorRegistry(sprite.renderWorker);
		const key = JSON.stringify([message.src, message.width, message.height, message.offsetY, message.sourceScale, message.animationData]);
		const previous = registry.get(message.spriteName);
		if (previous?.key === key) {
			if (previous.groundOffsetY !== undefined) applyGroundOffset(sprite, previous.groundOffsetY);
			else previous.instances.add(sprite);
			return;
		}
		const requestId = ++nextGroundAnchorRequestId;
		registry.set(message.spriteName, {key, requestId, src: message.src, offsetY: message.offsetY,
			height: message.height, instances: new Set([sprite])});
		sprite.renderWorker.postMessage({...message, requestId});
	}

	var Sprite = Class.extend({
		init: function (name, scale, renderWorker, tokenHash, assetType, nftId, deferImage) {
			this.name = name;
			this.scale = scale;
			this.isLoaded = false;
			this.offsetX = 0;
			this.offsetY = 0;
			this.groundOffsetY = 0;
			this.autoGroundAnchor = false;
			this.renderWorker = renderWorker;
			this.deferImage = deferImage === true;

			if (tokenHash !== undefined && assetType !== undefined) {
				this.loadNFTSprite(tokenHash, assetType, nftId);
			} else {
				const revision = typeof document !== 'undefined' && document.querySelector?.('meta[name="looperlands-client-revision"]')?.content;
				if (revision) {
					this.baseImageURL = new URL('/_client/' + revision + '/img/', window.location.href).href;
				} else if (['127.0.0.1', 'localhost', '[::1]'].includes(new URL(window.location.href).hostname)) {
					this.baseImageURL = 'img/';
				}
				else {
					// Avoid the jsDelivr GitHub proxy: denied downloads block game startup.
					this.baseImageURL = 'https://raw.githubusercontent.com/looperlands/looperlands/main/client/img/';
				}
				this.loadJSON(sprites[name]);
			}
		},

		loadNFTSprite: function (tokenHash, assetType, nftId) {
			if (assetType === "armor") {
				assetType = "looper";
			} else if (assetType === "bot") {
				assetType = "companion";
			}
			this.autoGroundAnchor = assetType === 'looper';
			this.groundAnchorSpriteName = this.autoGroundAnchor ? this.name : undefined;

			this.filepath = `https://looperlands.sfo3.digitaloceanspaces.com/assets/${assetType}/1/${tokenHash}.png`;
			console.log("Loading dynamic nft", tokenHash, assetType, this.filepath);

			let template;
			switch (assetType) {
				case "looper":
					template = sprites["clotharmor"];
					if (WoodlandFolk.isTokenHash(tokenHash)) {
						template = {...template, weaponGrip: "woodland"};
					}
					break;
				case "weapon":
					template = sprites["redsword"];
					break;
				case "fishingrod":
					template = sprites["NFT_344a35ef18eafc0708b2e42b14443db0990fa39977d9347fb256905cbd5ba819"];
					break;
				case "float":
					template = sprites["item-NFT_344a35ef18eafc0708b2e42b14443db0990fa39977d9347fb256905cbd5ba819"];
					this.filepath = `https://looperlands.sfo3.digitaloceanspaces.com/assets/fishingrod/1/${tokenHash}_icon.png`;
					this.useWebworker = false;
					break;
				case "companion":
					template = sprites["clotharmor"];
					break;
				case "ranged_weapon":
					template = sprites["NFT_ee955c3f7980209b84143b0d67f6e6617d22d13cbc8965054305a2080296b273"];
					template.projectiles = {
						"short": nftId.replace("0x", "NFT_short"),
						"medium": nftId.replace("0x", "NFT_medium"),
						"long": nftId.replace("0x", "NFT_long")
					}
					break;
				case "projectile_short":
					template = sprites["NFT_shortee955c3f7980209b84143b0d67f6e6617d22d13cbc8965054305a2080296b273"];
					nftId = nftId.replace("0x", "NFT_short");
					this.filepath = `https://looperlands.sfo3.digitaloceanspaces.com/assets/ranged_weapon/1/${tokenHash}_short.png`;
					break;
				case "projectile_medium":
					template = sprites["NFT_mediumee955c3f7980209b84143b0d67f6e6617d22d13cbc8965054305a2080296b273"];
					nftId = nftId.replace("0x", "NFT_medium");
					this.filepath = `https://looperlands.sfo3.digitaloceanspaces.com/assets/ranged_weapon/1/${tokenHash}_medium.png`;
					break;
				case "projectile_long":
					template = sprites["NFT_longee955c3f7980209b84143b0d67f6e6617d22d13cbc8965054305a2080296b273"];
					nftId = nftId.replace("0x", "NFT_long");
					this.filepath = `https://looperlands.sfo3.digitaloceanspaces.com/assets/ranged_weapon/1/${tokenHash}_long.png`;
					break;
				default:
					console.log("undefined json for", assetType);
			}
			this.dynamicNFT = true;
			if (!assetType.startsWith("projectile_")) {
				nftId = nftId.replace("0x", "NFT_");
			}
			// Forms share their NFT identity but need distinct renderer image slots.
			this.loadJSON(template, assetType === "looper" ? this.name : nftId);
		},

		loadJSON: function (data, id) {
			this.id = id === undefined ? data.id : id;
			this.filepath = this.filepath === undefined ? this.baseImageURL + this.scale + "/" + this.id + ".png" : this.filepath;
			this.animationData = data.animations;
			this.weaponGrip = data.weaponGrip;
			this.width = data.width;
			this.height = data.height;
			this.offsetX = (data.offset_x !== undefined) ? data.offset_x : -16;
			this.offsetY = (data.offset_y !== undefined) ? data.offset_y : -16;
			applyGroundOffset(this, 0);
			this.bubbleOffsetX = (data.bubble_offset_x !== undefined) ? data.bubble_offset_x : 0;
			this.bubbleOffsetY = (data.bubble_offset_y !== undefined) ? data.bubble_offset_y : 0;
			this.hasShadow = (data.hasShadow !== undefined) ? data.hasShadow : undefined;
			this.waterPose = data.waterPose;
			if (data.projectiles) { this.projectiles = data.projectiles; }
			this.load();
		},

		load: function () {
			// World artwork is fetched by the renderer when it first becomes visible.
			// Only sprites also drawn on the main thread need an Image up front.
			if (this.useWebworker !== false && (this.deferImage || this.dynamicNFT || this.id.startsWith("NFT_"))) {
				this.isLoaded = true;
				this.sendToWorker();
			} else {
				this.loadImage();
			}
		},

		getImage: function () {
			this.loadImage();
			return this.imageLoaded ? this.image : null;
		},

		whenImageLoaded: function () {
			this.loadImage();
			return this.imageReady || Promise.resolve(this.imageLoaded === true);
		},

		loadImage: function () {
			if (this.image || this.loadError) return;
			let self = this, resolveImage;
			this.imageReady = new Promise(resolve => { resolveImage = resolve; });

			let finished = false;
			const fail = function () {
				if (finished) return;
				finished = true;
				clearTimeout(timer);
				self.image.onload = self.image.onerror = null;
				self.loadError = new Error('Sprite artwork could not be loaded: ' + self.filepath);
				console.error('[sprite]', self.loadError.message);
				resolveImage(false);
			};
			// Startup queues many sprite requests; allow time for slower connections.
			const timer = setTimeout(fail, 120000);
			this.image = new Image();
			this.image.crossOrigin = "Anonymous";
			this.image.onload = function () {
				if (finished) return;
				finished = true;
				clearTimeout(timer);
				self.image.onload = self.image.onerror = null;
				if (!self.workerRegistered) self.sendToWorker();
				self.imageLoaded = true;
				self.isLoaded = true;
				resolveImage(true);
			};
			this.image.onerror = fail;
			this.image.src = this.filepath;
		},

		sendToWorker: function () {
			let self = this;
			let src;
			if (!this.dynamicNFT) {
				src = new URL(this.filepath, window.location.href).href;
			} else {
				src = this.filepath;
			}

			const message = {
				"type": "loadSprite",
				"id": self.id,
				"spriteName": self.name,
				"src": src,
				"animationData": self.animationData,
				"width": self.width,
				"height": self.height,
				"offsetX": self.offsetX,
				"offsetY": self.offsetY,
				"autoGroundAnchor": self.autoGroundAnchor,
				"sourceScale": self.dynamicNFT ? 1 : self.scale
			};
			if (self.autoGroundAnchor) registerGroundAnchor(self, message);
			else {
				groundAnchorWorkers.get(self.renderWorker)?.delete(self.name);
				self.renderWorker.postMessage(message);
			}
			this.workerRegistered = true;
		},

		createAnimation: function (name) {
			const data = this.animationData[name];
			if (!data) return null;
			const animation = new Animation(name, data.length, data.row, this.width, this.height);
			if (data.speed !== undefined) animation.setSpeed(data.speed);
			return animation;
		},

		createAnimations: function () {
			const animations = {};
			for (const name in this.animationData) {
				animations[name] = this.createAnimation(name);
			}
			return animations;
		},

		createHurtSprite: function () {
			var canvas = document.createElement('canvas'),
				ctx = canvas.getContext('2d', { willReadFrequently: true }),
				width = this.image.width,
				height = this.image.height,
				spriteData, data;

			canvas.width = width;
			canvas.height = height;
			ctx.drawImage(this.image, 0, 0, width, height);

			try {
				spriteData = ctx.getImageData(0, 0, width, height);
				data = spriteData.data;

				for (var i = 0; i < data.length; i += 4) {
					data[i] = 255;
					data[i + 1] = data[i + 2] = 75;
				}
				spriteData.data = data;
				ctx.putImageData(spriteData, 0, 0);

				this.whiteSprite = {
					weaponGrip: this.weaponGrip,
					image: canvas,
					isLoaded: true,
					offsetX: this.offsetX,
					offsetY: this.offsetY,
					groundOffsetY: this.groundOffsetY,
					groundAnchorSpriteName: this.groundAnchorSpriteName,
					width: this.width,
					height: this.height
				};
			} catch (e) {
				console.error("Error getting image data for sprite : " + this.name);
			}
		},

		getHurtSprite: function () {
			return this.whiteSprite;
		},

		createSilhouette: function () {
			var canvas = document.createElement('canvas'),
				ctx = canvas.getContext('2d', { willReadFrequently: true }),
				width = this.image.width,
				height = this.image.height,
				spriteData, finalData, data;

			canvas.width = width;
			canvas.height = height;
			ctx.drawImage(this.image, 0, 0, width, height);
			data = ctx.getImageData(0, 0, width, height).data;
			finalData = ctx.getImageData(0, 0, width, height);
			var fdata = finalData.data;

			var getIndex = function (x, y) {
				return ((width * (y - 1)) + x - 1) * 4;
			};

			var getPosition = function (i) {
				var x, y;

				i = (i / 4) + 1;
				x = i % width;
				y = ((i - x) / width) + 1;

				return { x: x, y: y };
			};

			var hasAdjacentPixel = function (i) {
				var pos = getPosition(i);

				if (pos.x < width && !isBlankPixel(getIndex(pos.x + 1, pos.y))) {
					return true;
				}
				if (pos.x > 1 && !isBlankPixel(getIndex(pos.x - 1, pos.y))) {
					return true;
				}
				if (pos.y < height && !isBlankPixel(getIndex(pos.x, pos.y + 1))) {
					return true;
				}
				if (pos.y > 1 && !isBlankPixel(getIndex(pos.x, pos.y - 1))) {
					return true;
				}
				return false;
			};

			var isBlankPixel = function (i) {
				if (i < 0 || i >= data.length) {
					return true;
				}
				return data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 0 && data[i + 3] === 0;
			};

			for (var i = 0; i < data.length; i += 4) {
				if (isBlankPixel(i) && hasAdjacentPixel(i)) {
					fdata[i] = fdata[i + 1] = 255;
					fdata[i + 2] = 150;
					fdata[i + 3] = 150;
				}
			}

			finalData.data = fdata;
			ctx.putImageData(finalData, 0, 0);

			this.silhouetteSprite = {
				weaponGrip: this.weaponGrip,
				id: this.name + "_hl",
				name: this.name + "_silhouette",
				image: canvas,
				isLoaded: true,
				offsetX: this.offsetX,
				offsetY: this.offsetY,
				groundOffsetY: this.groundOffsetY,
				groundAnchorSpriteName: this.groundAnchorSpriteName,
				width: this.width,
				height: this.height,
				hasShadow: this.hasShadow
			};

			this.renderWorker.postMessage({
				"type": "loadSprite",
				"id": this.silhouetteSprite.id,
				"spriteName": this.name + "_silhouette",
				"src": canvas.toDataURL(),
				"animationData": self.animationData,
				"width": self.width,
				"height": self.height,
				"offsetX": self.offsetX,
				"offsetY": self.offsetY
			});
		},

		getUrlByScale: function (scale) {
			return this.baseImageURL + scale + "/" + this.id + ".png";
		}
	});

	return Sprite;
});
