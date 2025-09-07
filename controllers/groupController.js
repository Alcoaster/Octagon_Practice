const { Group, GroupRequest, User } = require('../models');
const Pagination = require('../utils/pagination');
const { Op } = require('sequelize');
const GroupController = {
    /**
     * Получить все одобренные группы
     */
    async getApprovedRequests() {
        try {
            return await GroupRequest.findAll({
                where: { status: 'approved' },
                include: [{
                    model: User,
                    as: 'user',
                    attributes: ['id', 'firstName', 'lastName', 'username']
                }],
                order: [['processedAt', 'DESC']]
            });
        } catch (error) {
            console.error('❌ Ошибка в getApprovedRequests:', error);
            throw error;
        }
    },
    async getApprovedGroups() {
        try {
            return await Group.findAll({
                where: { 
                    isApproved: true,
                    name : { [Op.ne]: 'Администраторы'}
                },
                order: [['name', 'ASC']]
            });
        } catch (error) {
            console.error('❌ Ошибка в getApprovedGroups:', error);
            throw error;
        }
    },
    /**
     * Получить административные группы
     */
    async getAdminGroups() {
        try {
            return await Group.findAll({
                where: { 
                    name: 'Администраторы' 
                }
            });
        } catch (error) {
            console.error('❌ Ошибка в getAdminGroups:', error);
            throw error;
        }
    },
    /**
     * Отправить список групп с пагинацией
     */
    async sendGroupsList(bot, chatId, page = 1) {
        try {
            const groups = await this.getApprovedGroups();
            
            // Простая пагинация
            const totalPages = Math.ceil(groups.length / 8);
            const startIndex = (page - 1) * 8;
            const endIndex = startIndex + 8;
            
            // Создаем кнопки для групп
            const buttons = groups.slice(startIndex, endIndex).map(group => [
                { text: group.name, callback_data: `group_${group.id}` }
            ]);

            // Кнопки пагинации
            const paginationButtons = [];
            if (page > 1) {
                paginationButtons.push({ text: '◀️ Назад', callback_data: `group_page_${page - 1}` });
            }
            if (page < totalPages) {
                paginationButtons.push({ text: 'Вперед ▶️', callback_data: `group_page_${page + 1}` });
            }
            
            // Добавляем кнопки пагинации если они есть
            if (paginationButtons.length > 0) {
                buttons.push(paginationButtons);
            }

            // ✅ ДОБАВЛЯЕМ КНОПКУ "ДОБАВИТЬ ГРУППУ"
            buttons.push([{ text: '➕ Добавить группу', callback_data: 'request_new_group' }]);

            const text = `*Выберите вашу группу:*\n\nСтраница: ${page} из ${totalPages}\nВсего групп: ${groups.length}`;

            await bot.sendMessage(chatId, text, {
                parse_mode: 'Markdown',
                reply_markup: { inline_keyboard: buttons }
            });
        } catch (error) {
            console.error('❌ Ошибка в sendGroupsList:', error);
            throw error;
        }
    },

    /**
     * Создать заявку на новую группу
     */
    async createGroupRequest(userId, groupName) {
        try {
            // Проверяем, существует ли уже группа или заявка
            const existingGroup = await Group.findOne({ where: { name: groupName } });
            const existingRequest = await GroupRequest.findOne({ 
                where: { 
                    groupName: groupName,
                    status: 'pending'
                } 
            });

            if (existingGroup) {
                throw new Error('Группа с таким названием уже существует!');
            }

            if (existingRequest) {
                throw new Error('Заявка на эту группу уже ожидает модерации!');
            }

            // Создаем заявку
            return await GroupRequest.create({
                groupName: groupName,
                userId: userId,
                status: 'pending'
            });
        } catch (error) {
            console.error('❌ Ошибка в createGroupRequest:', error);
            throw error;
        }
    },

    /**
     * Получить все заявки на модерации
     */
    async getPendingRequests() {
        try {
            return await GroupRequest.findAll({
                where: { status: 'pending' },
                include: [{
                    model: User,
                    as: 'user',
                    attributes: ['id', 'firstName', 'lastName', 'username']
                }],
                order: [['createdAt', 'ASC']]
            });
        } catch (error) {
            console.error('❌ Ошибка в getPendingRequests:', error);
            throw error;
        }
    },

    /**
     * Получить заявку по ID
     */
    async getRequestById(requestId) {
        try {
            return await GroupRequest.findByPk(requestId, {
                include: [{
                    model: User,
                    as: 'user',
                    attributes: ['id', 'firstName', 'lastName', 'username']
                }]
            });
        } catch (error) {
            console.error('❌ Ошибка в getRequestById:', error);
            throw error;
        }
    },

    /**
     * Отправить список заявок на модерацию
     */
    async sendPendingRequestsList(bot, chatId, page = 1) {
        try {
            const requests = await this.getPendingRequests();
            
            if (requests.length === 0) {
                await bot.sendMessage(chatId, '📭 Нет заявок на модерацию.');
                return;
            }

            const keyboard = Pagination.createPaginationKeyboard(
                requests, 
                page, 
                5, 
                'group_request',
                (request) => ({ 
                    text: `${request.groupName} (от ${request.user.firstName})` 
                })
            );

            const text = Pagination.createPaginationText(
                'Заявки на модерации:', 
                page, 
                Math.ceil(requests.length / 5), 
                requests.length
            );

            await bot.sendMessage(chatId, text, {
                parse_mode: 'Markdown',
                ...keyboard
            });
        } catch (error) {
            console.error('❌ Ошибка в sendPendingRequestsList:', error);
            throw error;
        }
    },

    /**
     * Одобрить заявку на группу
     */
    async approveGroupRequest(requestId, adminId) {
        try {
            const request = await this.getRequestById(requestId);
            if (!request) {
                throw new Error('Заявка не найдена');
            }

            // Создаем группу
            const group = await Group.create({
                name: request.groupName,
                isApproved: true
            });

            // Обновляем заявку
            await request.update({
                status: 'approved',
                processedBy: adminId,
                processedAt: new Date(),
                groupId: group.id
            });

            return { group, request };
        } catch (error) {
            console.error('❌ Ошибка в approveGroupRequest:', error);
            throw error;
        }
    },

    /**
     * Отклонить заявку на группу
     */
    async rejectGroupRequest(requestId, adminId, reason = '') {
        try {
            const request = await this.getRequestById(requestId);
            if (!request) {
                throw new Error('Заявка не найдена');
            }

            await request.update({
                status: 'rejected',
                processedBy: adminId,
                processedAt: new Date(),
                rejectionReason: reason
            });

            return request;
        } catch (error) {
            console.error('❌ Ошибка в rejectGroupRequest:', error);
            throw error;
        }
    },
    async sendApprovedRequestsList(bot, chatId, page = 1) {
    try {
        const requests = await this.getApprovedRequests();
        
        if (requests.length === 0) {
            await bot.sendMessage(chatId, '📭 Нет принятых заявок.');
            return;
        }

        const keyboard = Pagination.createPaginationKeyboard(
            requests, 
            page, 
            5, 
            'approved_request',
            (request) => ({ 
                text: `${request.groupName} (от ${request.user.firstName})` 
            })
        );

        const text = Pagination.createPaginationText(
            'Принятые заявки на группы:', 
            page, 
            Math.ceil(requests.length / 5), 
            requests.length
        );

        await bot.sendMessage(chatId, text, {
            parse_mode: 'Markdown',
            ...keyboard
        });
    } catch (error) {
        console.error('❌ Ошибка в sendApprovedRequestsList:', error);
        throw error;
    }
}
};

module.exports = GroupController;