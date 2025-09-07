const { User, UserGroup, Group, SubjectRequest, Subject} = require('../models');
const groupController = require('./groupController');
const userController = require('./userController');
const Pagination = require('../utils/pagination');
const  AdminController = {
    /**
     * Проверить, является ли пользователь администратором
     */
    async isAdmin(userId) {
        try {
            console.log(`🔍 Проверка прав администратора для user ID: ${userId}`);
            
            const user = await userController.getUserById(userId);
            if (!user) return false;
            
            // Жестко задаем только один ID администратора
            const ADMIN_TELEGRAM_ID = 1090493508; // Замените на нужный ID
            const userIsAdmin = user.telegramId === ADMIN_TELEGRAM_ID;
            
            console.log(`👮‍♂️ Пользователь ${user.telegramId} является админом: ${userIsAdmin}`);
            return userIsAdmin;
            
        } catch (error) {
            console.error('❌ Ошибка в isAdmin:', error);
            return false;
        }
    },
    /**
     * Обработка выбора заявки для модерации
     */
    async handleGroupRequestSelection(adminId, requestId, bot, chatId) {
        try {
            const isAdmin = await this.isAdmin(adminId);
            if (!isAdmin) {
                await bot.sendMessage(chatId, '❌ У вас нет прав для модерации заявок.');
                return;
            }

            const request = await groupController.getRequestById(requestId);
            if (!request) {
                await bot.sendMessage(chatId, '❌ Заявка не найдена.');
                return;
            }

            // Показываем меню модерации для выбранной заявки
            await this.showRequestModerationMenu(request, bot, chatId);
        } catch (error) {
            console.error('❌ Ошибка в handleGroupRequestSelection:', error);
            throw error;
        }
    },
    /**
     * Показать меню модерации заявки
     */
    async showRequestModerationMenu(request, bot, chatId) {
        const text = `📋 *Заявка на группу:* ${request.groupName}\n` +
                     `👤 *От пользователя:* ${request.user.firstName} ${request.user.lastName}\n` +
                     `📅 *Дата подачи:* ${request.createdAt.toLocaleDateString()}\n\n` +
                     `Выберите действие:`;

        const keyboard = {
            reply_markup: {
                inline_keyboard: [
                    [
                        { text: '✅ Одобрить', callback_data: `approve_request_${request.id}` },
                        { text: '❌ Отклонить', callback_data: `reject_request_${request.id}` }
                    ],
                    [
                        { text: '🔙 Назад к списку', callback_data: 'back_to_requests' }
                    ]
                ]
            }
        };

        await bot.sendMessage(chatId, text, { parse_mode: 'Markdown', ...keyboard });
    },

    /**
     * Обработка одобрения заявки
     */
    async handleApproveRequest(adminId, requestId, bot, chatId) {
        try {
            const isAdmin = await this.isAdmin(adminId);
            if (!isAdmin) {
                await bot.sendMessage(chatId, '❌ У вас нет прав для модерации заявок.');
                return;
            }

            const result = await groupController.approveGroupRequest(requestId, adminId);
            
            await bot.sendMessage(chatId, 
                `✅ Группа "${result.group.name}" успешно создана!`,
                { reply_markup: { remove_keyboard: true } }
            );

            // Уведомляем пользователя
            await this.notifyUserAboutRequestStatus(
                result.request.userId, 
                `✅ Ваша заявка на группу "${result.group.name}" одобрена!`,
                bot
            );
        } catch (error) {
            console.error('❌ Ошибка в handleApproveRequest:', error);
            await bot.sendMessage(chatId, '❌ Ошибка при одобрении заявки.');
        }
    },

    /**
     * Обработка отклонения заявки
     */
    async handleRejectRequest(adminId, requestId, bot, chatId) {
        try {
            const isAdmin = await this.isAdmin(adminId);
            if (!isAdmin) {
                await bot.sendMessage(chatId, '❌ У вас нет прав для модерации заявок.');
                return;
            }

            // Спрашиваем причину отклонения
            await bot.sendMessage(chatId, '📝 Укажите причину отклонения заявки:', {
                reply_markup: {
                    keyboard: [['❌ Отменить']],
                    resize_keyboard: true
                }
            });

            // Сохраняем состояние для ожидания причины
            const user = await User.findByPk(adminId);
            await user.update({
                state: {
                    action: 'rejecting_request',
                    step: 'waiting_for_reason',
                    requestId: requestId
                }
            });
        } catch (error) {
            console.error('❌ Ошибка в handleRejectRequest:', error);
            throw error;
        }
    },

    /**
     * Уведомить пользователя о статусе заявки
     */
    async notifyUserAboutRequestStatus(userId, message, bot) {
        try {
            const user = await userController.getUserById(userId);
            if (user && user.telegramId) {
                await bot.sendMessage(user.telegramId, message);
            }
        } catch (error) {
            console.error('❌ Ошибка при уведомлении пользователя:', error);
        }
    },
    /**
     * Проверить, является ли пользователь куратором
     */
    async isCurator(userId, groupId) {
        try {
            console.log(`🔍 Проверка прав куратора: user=${userId}, group=${groupId}`);
            
            const userGroup = await UserGroup.findOne({
                where: {
                    userId: userId,
                    groupId: groupId,
                    role: ['curator', 'admin']
                }
            });
            
            console.log(`📊 Найдена запись UserGroup:`, userGroup);
            return !!userGroup;
        } catch (error) {
            console.error('❌ Ошибка в isCurator:', error);
            return false;
        }
    },
    /**
     * Выдать роль пользователю
     */
    async assignRole(adminId, userId, groupId, role) {
        try {
            // Проверяем что админ имеет права
            const isAdmin = await this.isAdmin(adminId);
            if (!isAdmin) throw new Error('Недостаточно прав');

            // Создаем или обновляем связь пользователь-группа
            const [userGroup, created] = await UserGroup.findOrCreate({
                where: { userId, groupId },
                defaults: { role }
            });

            if (!created) {
                await userGroup.update({ role });
            }

            return userGroup;
        } catch (error) {
            console.error('❌ Ошибка в assignRole:', error);
            throw error;
        }
    },

    /**
     * Получить список пользователей группы
     */
    async getGroupUsers(groupId) {
        try {
            return await User.findAll({
                include: [{
                    model: Group,
                    as: 'groups',
                    through: { where: { groupId } },
                    where: { id: groupId }
                }]
            });
        } catch (error) {
            console.error('❌ Ошибка в getGroupUsers:', error);
            throw error;
        }
    },

    /**
     * Показать меню управления ролями
     */
    async showRoleManagementMenu(bot, chatId, adminId) {
        try {
            const groups = await Group.findAll({ where: { isApproved: true } });
            
            const keyboard = {
                reply_markup: {
                    inline_keyboard: [
                        ...groups.map(group => [
                            { text: group.name, callback_data: `manage_roles_group_${group.id}` }
                        ]),
                        [{ text: '👤 По ID пользователя', callback_data: 'manage_roles_by_id' }],
                        [{ text: '🔙 Назад', callback_data: 'back_to_admin' }]
                    ]
                }
            };

            await bot.sendMessage(chatId, '👥 Выберите группу для управления ролями:', keyboard);
        } catch (error) {
            console.error('❌ Ошибка в showRoleManagementMenu:', error);
            throw error;
        }
    },
    /**
     * Отправить уведомление группе
     */
    async sendGroupNotification(bot, groupId, message) {
        try {
            const users = await this.getGroupUsers(groupId);
            
            for (const user of users) {
                if (user.telegramId) {
                    await bot.sendMessage(user.telegramId, `📢 Уведомление от куратора:\n${message}`);
                }
            }
            
            return users.length;
        } catch (error) {
            console.error('❌ Ошибка в sendGroupNotification:', error);
            throw error;
        }
    },
    /**
     * Показать меню пользователей группы для выдачи ролей
     */
    async showGroupUsersMenu(bot, chatId, groupId) {
        try {
            const users = await this.getGroupUsers(groupId);
            const group = await Group.findByPk(groupId);

            const keyboard = {
                reply_markup: {
                    inline_keyboard: [
                        ...users.map(user => [
                            { 
                                text: `${user.firstName} ${user.lastName || ''} (${user.username || 'нет username'})`, 
                                callback_data: `select_user_${user.id}_${groupId}`
                            }
                        ]),
                        [{ text: '🔙 Назад', callback_data: 'back_to_role_management' }]
                    ]
                }
            };

            await bot.sendMessage(chatId, `👥 Пользователи группы "${group.name}":`, keyboard);
        } catch (error) {
            console.error('❌ Ошибка в showGroupUsersMenu:', error);
            throw error;
        }
    },

    /**
     * Показать меню выбора роли для пользователя
     */
    async showRoleSelectionMenu(bot, chatId, userId, groupId) {
        try {
            const user = await User.findByPk(userId);
            const group = await Group.findByPk(groupId);
            const currentRole = await UserGroup.findOne({ where: { userId, groupId } });

            const text = `👤 Пользователь: ${user.firstName} ${user.lastName || ''}\n` +
                        `🏫 Группа: ${group.name}\n` +
                        `🎭 Текущая роль: ${currentRole?.role || 'нет роли'}\n\n` +
                        `Выберите новую роль:`;

            const keyboard = {
                reply_markup: {
                    inline_keyboard: [
                        [
                            { text: '👥 Участник', callback_data: `set_role_member_${userId}_${groupId}` },
                            { text: '🎓 Куратор', callback_data: `set_role_curator_${userId}_${groupId}` }
                        ],
                        [
                            { text: '🔙 Назад', callback_data: `manage_roles_group_${groupId}` }
                        ]
                    ]
                }
            };

            await bot.sendMessage(chatId, text, keyboard);
        } catch (error) {
            console.error('❌ Ошибка в showRoleSelectionMenu:', error);
            throw error;
        }
    },
    /**
     * Получить группы где пользователь является куратором
     */
    async getCuratorGroups(userId) {
        try {
            const userGroups = await UserGroup.findAll({
                where: {
                    userId: userId,
                    role: ['curator', 'admin']
                },
                include: [{
                    model: Group,
                    as: 'group'
                }]
            });
            
            return userGroups.map(ug => ug.group);
        } catch (error) {
            console.error('❌ Ошибка в getCuratorGroups:', error);
            return [];
        }
    },
    /**
     * Получить заявки на модерацию предметов
     */
    async getPendingSubjectRequests() {
        try {
            return await SubjectRequest.findAll({
                where: { status: 'pending' },
                include: [
                    {
                        model: User,
                        as: 'user',
                        attributes: ['id', 'firstName', 'lastName', 'username']
                    },
                    {
                        model: Group,
                        as: 'group',
                        attributes: ['id', 'name']
                    }
                ],
                order: [['createdAt', 'ASC']]
            });
        } catch (error) {
            console.error('❌ Ошибка в getPendingSubjectRequests:', error);
            throw error;
        }
    },

    /**
     * Одобрить заявку на предмет
     */
    async approveSubjectRequest(requestId, adminId) {
        try {
            const request = await SubjectRequest.findByPk(requestId, {
                include: [{
                    model: Group,
                    as: 'group'
                }]
            });
            
            if (!request) throw new Error('Заявка не найдена');

            // Создаем предмет
            const subject = await Subject.create({
                name: request.name,
                groupId: request.groupId,
                status: 'approved',
                addedBy: request.userId
            });

            // Обновляем заявку
            await request.update({
                status: 'approved',
                processedBy: adminId
            });

            return { subject, request };
        } catch (error) {
            console.error('❌ Ошибка в approveSubjectRequest:', error);
            throw error;
        }
    },
    /**
     * Показать заявки на модерацию предметов
     */
    async showPendingSubjectRequests(bot, chatId, page = 1) {
        try {
            const requests = await this.getPendingSubjectRequests();
            
            if (requests.length === 0) {
                await bot.sendMessage(chatId, '📭 Нет заявок на модерацию предметов.');
                return;
            }

            const keyboard = Pagination.createPaginationKeyboard(
                requests, 
                page, 
                5, 
                'subject_request',
                (request) => ({ 
                    text: `${request.name} (от ${request.user.firstName})` 
                })
            );

            const text = Pagination.createPaginationText(
                'Заявки на модерацию предметов:', 
                page, 
                Math.ceil(requests.length / 5), 
                requests.length
            );

            await bot.sendMessage(chatId, text, {
                parse_mode: 'Markdown',
                ...keyboard
            });
        } catch (error) {
            console.error('❌ Ошибка в showPendingSubjectRequests:', error);
            throw error;
        }
    },
    /**
     * Показать список всех пользователей для выдачи ролей
     */
    async showAllUsersForRoleManagement(bot, chatId, page = 1) {
        try {
            const users = await User.findAll({
                order: [['telegramId', 'ASC']],
                attributes: ['id', 'telegramId', 'firstName', 'lastName', 'username']
            });

            if (users.length === 0) {
                await bot.sendMessage(chatId, '📭 Нет пользователей в системе.');
                return;
            }

            // Создаем клавиатуру с пагинацией
            const keyboard = Pagination.createPaginationKeyboard(
                users, 
                page, 
                10, 
                'user_id', // префикс для callback
                (user) => ({ 
                    text: `${user.telegramId} - ${user.firstName} ${user.lastName || ''} (${user.username || 'нет username'})`
                })
            );

            const text = Pagination.createPaginationText(
                '👥 Выберите пользователя по ID:', 
                page, 
                Math.ceil(users.length / 10), 
                users.length
            );

            await bot.sendMessage(chatId, text, {
                parse_mode: 'Markdown',
                ...keyboard
            });
        } catch (error) {
            console.error('❌ Ошибка в showAllUsersForRoleManagement:', error);
            throw error;
        }
    },
    /**
     * Показать меню модерации заявки на предмет
     */
    async showSubjectRequestModerationMenu(bot, chatId, requestId) {
        try {
            const request = await SubjectRequest.findByPk(requestId, {
                include: [
                    { model: User, as: 'user' },
                    { model: Group, as: 'group' }
                ]
            });

            const text = `📚 *Заявка на предмет:* ${request.name}\n` +
                        `👤 *От пользователя:* ${request.user.firstName} ${request.user.lastName}\n` +
                        `🏫 *Группа:* ${request.group.name}\n` +
                        `📅 *Дата подачи:* ${request.createdAt.toLocaleDateString()}\n\n` +
                        `Выберите действие:`;

            const keyboard = {
                reply_markup: {
                    inline_keyboard: [
                        [
                            { text: '✅ Одобрить', callback_data: `approve_subject_${request.id}` },
                            { text: '❌ Отклонить', callback_data: `reject_subject_${request.id}` }
                        ],
                        [
                            { text: '🔙 Назад к списку', callback_data: 'back_to_subject_requests' }
                        ]
                    ]
                }
            };

            await bot.sendMessage(chatId, text, { parse_mode: 'Markdown', ...keyboard });
        } catch (error) {
            console.error('❌ Ошибка в showSubjectRequestModerationMenu:', error);
            throw error;
        }
    },
    // В adminController.js добавляем метод
    async showSubjectManagementMenu(bot, chatId, userId) {
        try {
            const user = await userController.getUserById(userId);
            if (!user || !user.currentGroupId) {
                await bot.sendMessage(chatId, '❌ Сначала выберите группу!');
                return;
            }

            // Проверяем права куратора
            const isCurator = await this.isCurator(userId, user.currentGroupId);
            if (!isCurator) {
                await bot.sendMessage(chatId, '❌ Недостаточно прав!');
                return;
            }

            // Получаем предметы группы
            const subjects = await Subject.findAll({ 
                where: { groupId: user.currentGroupId, status: 'approved' } 
            });

            const keyboard = {
                reply_markup: {
                    inline_keyboard: [
                        ...subjects.map(subj => [
                            { text: `❌ Удалить ${subj.name}`, callback_data: `delete_subject_${subj.id}` }
                        ]),
                        [{ text: '➕ Добавить предмет', callback_data: 'add_subject_curator' }],
                        [{ text: '🔙 Назад', callback_data: 'back_to_admin' }]
                    ]
                }
            };

            await bot.sendMessage(chatId, '📚 Управление предметами группы:', keyboard);
        } catch (error) {
            console.error('❌ Ошибка в showSubjectManagementMenu:', error);
            throw error;
        }
    }
}

module.exports = AdminController;