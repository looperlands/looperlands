const {effectiveLevel} = require('./eventequipment');
const Formulas = require('./formulas.js');
const dao = require('./dao.js');
const syncExperience = require('./experiencesync.js');

const XP_BATCH_SIZE = 500;
class NFTWeapon {

    constructor(walletId, nftId, player) {
        //console.log("Creating NFTWeapon: ", nftId, walletId);
        this.nftId = nftId.replace("NFT_", "0x");
        this.walletId = walletId;
        this.trait = undefined;
        this.experience = undefined;
        this.level = 1;
        this.accumulatedExperience = 0;
        this.weaponClass = null;
        this.player = player
    }

    async loadWeaponData() {
        const response = await dao.loadNFTWeapon(this.walletId, this.nftId);

        this.experience = response.xp;
        this.trait = response.trait;
        if (!this.trait) {
            await this.#setTraitInServer();
        }
        this.level = Formulas.level(this.experience);

        if(response.class === 'null') {
            response.class = null;
        }
        
        if (response.class) {
            this.weaponClass = response.class;
        } else if (this.isRanged()) {
            this.weaponClass = "bow";
        }
    }

    async #setTraitInServer() {
        try {
            const trait = await dao.saveNFTWeaponTrait(this.walletId, this.nftId);
            //console.log("Got trait: ", trait, this.walletId, this.nftId);
            this.trait = trait;
        } catch (error) {
            console.error(error);
        }
    }

    isTraitActive() {
        if (this.getTrait() === "speed") {
            return true;
        }
        let chance = Math.floor(Math.random() * 100);
        chance += this.getLevel() * 0.5;
        return chance >= 89; // base level is 1, so base chance of trait is 10%
    }

    async incrementExperience(damageDealt) {
        try {
            damageDealt = damageDealt/4;
            damageDealt = Math.round(damageDealt);
            const xp = Math.ceil(this.player.playerClassModifiers.xp * damageDealt);

            this.accumulatedExperience += xp;
            this.experience += xp;
            let updatedLevel = Formulas.level(this.experience);
            if (updatedLevel > this.level) {
                this.level = updatedLevel;
            }
            if (this.accumulatedExperience > XP_BATCH_SIZE) {
                this.syncExperience();
            }
        } catch(error) {
            console.error(error);
        }
    }

    async syncExperience() {
        try {
            await syncExperience(
                this,
                XP_BATCH_SIZE,
                xp => dao.saveNFTWeaponExperience(this.walletId, this.nftId, xp),
                xp => { this.experience = xp; }
            );
            return true;
        } catch (error) {
            console.error("Error synching experience", this.walletId, this.nftId, error);
            return false;
        }
    }

    getLevel() {
        return effectiveLevel(this.player, 'weaponLevel', this.level);
    }
    
    getTrait() {
        return this.trait;
    }

    isRanged() {
        return Types.isRangedWeapon(Types.getKindFromString(this.nftId.replace("0x", "NFT_")));
    }
}

exports.NFTWeapon = NFTWeapon;
