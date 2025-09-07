const { User, Group, UserGroup } = require('../models');

class UserController {
    /**
     * Найти или создать пользователя
     */
    async findOrCreateUser(userData) {
        try {
            const [user, created] = await User.findOrCreate({
                where: { telegramId: userData.telegramId },
                defaults: {
                    firstName: userData.firstName,
                    lastName: userData.lastName || '',
                    username: userData.username || '',
                    state: {}
                },
                include: [{
                    model: Group,
                    as: 'groups',
                    through: { attributes: ['role'] }
                }]
            });

            if (created) {
                console.log(`✅ Новый пользователь создан: ${userData.firstName}`);
            } else {
                console.log(`👤 Пользователь найден: ${userData.firstName}`);
            }

            return user;
        } catch (error) {
            console.error('❌ Ошибка в findOrCreateUser:', error);
            throw error;
        }
    }

    /**
     * Получить пользователя по telegramId
     */
    async getUser(telegramId) {
    try {
        return await User.findOne({
            where: { telegramId },
            /** 
            include: [{
                model: Group,
                as: 'groups',
                through: { attributes: ['role'] }
            }]*/
        });
    } catch (error) {
        console.error('❌ Ошибка в getUser:', error);
        throw error;
    }
}

/**
 * Получить пользователя по ID
 */
async getUserById(userId) {
    try {
        return await User.findByPk(userId);
    } catch (error) {
        console.error('❌ Ошибка в getUserById:', error);
        return null;
    }
}

    /**
     * Установить группу пользователя
     */
    async setUserGroup(telegramId, groupId) {
        try {
            const user = await this.getUser(telegramId);
            const group = await Group.findByPk(groupId);

            if (!user || !group) {
                throw new Error('Пользователь или группа не найдены');
            }

            // Проверяем, есть ли уже связь
            const existingRelation = await UserGroup.findOne({
                where: { userId: user.id, groupId: group.id }
            });

            if (!existingRelation) {
                // Создаем связь с ролью 'member'
                await UserGroup.create({
                    userId: user.id,
                    groupId: group.id,
                    role: 'member'
                });
            }

            // Обновляем текущую группу пользователя
            await user.update({ currentGroupId: group.id });

            return true;
        } catch (error) {
            console.error('❌ Ошибка в setUserGroup:', error);
            throw error;
        }
    }

    /**
     * Установить состояние пользователя
     */
    async setUserState(telegramId, state) {
        try {
            const user = await this.getUser(telegramId);
            if (user) {
                await user.update({ state });
                return true;
            }
            return false;
        } catch (error) {
            console.error('❌ Ошибка в setUserState:', error);
            throw error;
        }
    }

    /**
     * Очистить состояние пользователя
     */
    async clearUserState(telegramId) {
        try {
            const user = await this.getUser(telegramId);
            if (user) {
                await user.update({ state: {} });
                return true;
            }
            return false;
        } catch (error) {
            console.error('❌ Ошибка в clearUserState:', error);
            throw error;
        }
    }

        async getCurrentGroup(telegramId) {
        try {
            const user = await this.getUser(telegramId);
            if (user && user.currentGroupId) {
                return await Group.findByPk(user.currentGroupId);
            }
            return null;
        } catch (error) {
            console.error('❌ Ошибка в getCurrentGroup:', error);
            throw error;
        }
    }
}

// Экспортируем экземпляр класса
module.exports = new UserController();