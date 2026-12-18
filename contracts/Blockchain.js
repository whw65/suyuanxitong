const Block = require('./Block.js');
const { syDuquQukuailian, syBaocunQukuailian } = require('./bendiCunchu.js');
const { jiaoyanShijianQianming } = require('./qianmingJiaoyan.js');

/**
 * 区块链核心类：维护区块数组、工作量证明、整链校验与本地持久化
 */
class Blockchain {
    constructor(cunchuLujing = null) {
        this.cunchuLujing = cunchuLujing;
        this.difficulty = 3;
        this.blockchain = [Block.genesis];

        if (this.cunchuLujing) {
            this.jiazaiBendiQukuailian();
        }
    }

    /**
     * 启动时加载本地账本；即使被篡改也先载入内存，便于报警并由 P2P 同步恢复
     */
    jiazaiBendiQukuailian() {
        const bendiLian = syDuquQukuailian(this.cunchuLujing);
        if (!bendiLian) {
            syBaocunQukuailian(this.cunchuLujing, this.blockchain);
            console.log('+++++++++++', '首次初始化本地账本:', this.cunchuLujing);
            return;
        }

        this.blockchain = bendiLian;
        const jieguo = this.jiaoyanQukuailianXiangqing(this.blockchain);
        if (jieguo.valid) {
            console.log('+++++++++++', '本地账本加载成功，当前区块数:', this.blockchain.length);
        } else {
            console.log('=-=-=-=-=-=', '警告：本地账本校验异常 ->', jieguo.reason);
        }
    }

    baocunBendiQukuailian() {
        if (this.cunchuLujing) {
            syBaocunQukuailian(this.cunchuLujing, this.blockchain);
        }
    }

    get() {
        return this.blockchain;
    }

    get latestBlock() {
        return this.blockchain[this.blockchain.length - 1];
    }

    isValidHashDifficulty(hash) {
        let i = 0;
        for (; i < hash.length; i++) {
            if (hash[i] !== '0') {
                break;
            }
        }
        return i >= this.difficulty;
    }

    calculateHash(index, previousHash, timestamp, data, nonce) {
        return Block.jisuanHash(index, previousHash, timestamp, data, nonce);
    }

    calculateHashForBlock(block) {
        const { index, previousHash, timestamp, data, nonce } = block;
        return this.calculateHash(index, previousHash, timestamp, data, nonce);
    }

    /**
     * 挖矿：生成下一个区块并落盘
     */
    mine(data) {
        const xinQuKuai = this.generateNextBlock(data);
        this.addBlock(xinQuKuai);
        return xinQuKuai;
    }

    generateNextBlock(data) {
        const nextIndex = this.latestBlock.index + 1;
        const previousHash = this.latestBlock.hash;
        let timestamp = Date.now();
        let nonce = 0;
        let nextHash = this.calculateHash(nextIndex, previousHash, timestamp, data, nonce);

        while (!this.isValidHashDifficulty(nextHash)) {
            nonce += 1;
            timestamp = Date.now();
            nextHash = this.calculateHash(nextIndex, previousHash, timestamp, data, nonce);
        }

        return new Block(nextIndex, previousHash, timestamp, data, nextHash, nonce);
    }

    addBlock(xinQuKuai) {
        if (!this.isValidNextBlock(xinQuKuai, this.latestBlock)) {
            throw new Error('无效区块：无法追加到当前链');
        }
        this.blockchain.push(xinQuKuai);
        this.baocunBendiQukuailian();
        console.log('*-*-*-*------****-----', `新区块 #${xinQuKuai.index} 已上链，hash: ${xinQuKuai.hash}`);
    }

    /**
     * 检查单个后继区块，合法返回 null，否则返回具体错误原因
     */
    jianchaHoujiQukuai(nextBlock, previousBlock) {
        if (!nextBlock || !previousBlock) {
            return '区块对象为空';
        }

        if (previousBlock.index + 1 !== nextBlock.index) {
            return `区块 #${nextBlock.index} 的索引不连续`;
        }
        if (previousBlock.hash !== nextBlock.previousHash) {
            return `区块 #${nextBlock.index} 的 previousHash 与上一匹配`;
        }
        if (this.calculateHashForBlock(nextBlock) !== nextBlock.hash) {
            return `区块 #${nextBlock.index} 的哈希与内容不匹配（数据可能被篡改）`;
        }
        if (!this.isValidHashDifficulty(nextBlock.hash)) {
            return `区块 #${nextBlock.index} 不满足工作量证明难度要求`;
        }

        // 业务区块必须带合法签名与正确角色权限
        const qianmingCuowu = jiaoyanShijianQianming(nextBlock.data);
        if (qianmingCuowu) {
            return `区块 #${nextBlock.index} 签名校验失败: ${qianmingCuowu}`;
        }
        return null;
    }

    isValidNextBlock(nextBlock, previousBlock) {
        return this.jianchaHoujiQukuai(nextBlock, previousBlock) === null;
    }

    /**
     * 详细校验整条链，返回是否合法、出错位置与原因
     */
    jiaoyanQukuailianXiangqing(chain = this.blockchain) {
        if (!Array.isArray(chain) || chain.length === 0) {
            return { valid: false, invalidIndex: 0, reason: '区块链为空' };
        }

        if (JSON.stringify(chain[0]) !== JSON.stringify(Block.genesis)) {
            return { valid: false, invalidIndex: 0, reason: '创世区块被修改或不一致' };
        }

        for (let i = 1; i < chain.length; i++) {
            const cuowu = this.jianchaHoujiQukuai(chain[i], chain[i - 1]);
            if (cuowu) {
                return {
                    valid: false,
                    invalidIndex: chain[i] ? chain[i].index : i,
                    reason: cuowu
                };
            }
        }

        return {
            valid: true,
            invalidIndex: -1,
            reason: '区块链校验通过，所有区块与业务签名完整有效'
        };
    }

    isValidChain(chain = this.blockchain) {
        return this.jiaoyanQukuailianXiangqing(chain).valid;
    }

    isChainLonger(chain) {
        return chain.length > this.blockchain.length;
    }

    /**
     * 用更长且合法的链替换本地链（P2P 同步 / 分叉处理 / 篡改恢复）
     */
    replaceChain(newChain) {
        if (!this.isValidChain(newChain)) {
            throw new Error('无效区块链：拒绝替换');
        }

        const bendiYouxiao = this.isValidChain(this.blockchain);
        const keyTihuan = this.isChainLonger(newChain) || (!bendiYouxiao && newChain.length >= this.blockchain.length);
        if (!keyTihuan) {
            return false;
        }

        this.blockchain = JSON.parse(JSON.stringify(newChain));
        this.baocunBendiQukuailian();
        console.log('+-+-+-+-+-+-+-+-+', '本地区块链已同步替换，最新高度:', this.blockchain.length);
        return true;
    }
}

module.exports = Blockchain;
