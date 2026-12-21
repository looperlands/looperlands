define(function () {
    // Keep pixels on this device. The quest server only receives subject IDs.
    function open() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open('looperlands-photos', 1);
            request.onupgradeneeded = () => {
                const store = request.result.createObjectStore('photos', {keyPath: 'id', autoIncrement: true});
                store.createIndex('byOwner', ['owner', 'taken']);
            };
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result);
        });
    }

    async function transaction(mode, run) {
        const db = await open();
        try {
            return await new Promise((resolve, reject) => {
                const tx = db.transaction('photos', mode);
                tx.onabort = () => reject(tx.error);
                const result = run(tx.objectStore('photos'));
                tx.oncomplete = () => resolve(result());
            });
        } finally {
            db.close();
        }
    }

    function owner(storage) {
        return JSON.stringify([storage.walletId, storage.nftId]);
    }

    async function save(storage, place, image) {
        const record = {owner: owner(storage), place, taken: Date.now(), image: await image};
        if (!record.image) throw new Error('Empty photo');
        return transaction('readwrite', store => {
            const request = store.add(record);
            return () => request.result;
        });
    }

    // A reply may arrive while another shot is encoding. Only label its own print.
    function label(id, subjects) {
        return transaction('readwrite', store => {
            const photo = store.get(id);
            photo.onsuccess = () => {
                if (photo.result) store.put({...photo.result, subjects});
            };
            return () => undefined;
        });
    }

    function byOwner(store, storage) {
        const user = owner(storage);
        return {index: store.index('byOwner'), range: IDBKeyRange.bound([user, 0], [user, Number.MAX_SAFE_INTEGER])};
    }

    function keys(storage) {
        return transaction('readonly', store => {
            const {index, range} = byOwner(store, storage);
            const request = index.getAllKeys(range);
            return () => request.result.reverse();
        });
    }

    function findSubjects(storage, subjects) {
        const wanted = new Set(subjects), photos = new Map();
        return transaction('readonly', store => {
            const {index, range} = byOwner(store, storage);
            const request = index.openCursor(range, 'prev');
            request.onsuccess = () => {
                const cursor = request.result;
                if (!cursor) return;
                for (const name of cursor.value.subjects || []) {
                    if (wanted.delete(name)) photos.set(name, cursor.value.image);
                }
                if (wanted.size) cursor.continue();
            };
            return () => photos;
        });
    }

    function read(ids) {
        return transaction('readonly', store => {
            const requests = ids.map(id => store.get(id));
            return () => requests.map(request => request.result);
        });
    }

    return {save, label, keys, read, findSubjects};
});
