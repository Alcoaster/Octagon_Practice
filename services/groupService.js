const { GroupRequest, Group, User } = require('../models');

class GroupRequestService {
  // Создание заявки на новую группу
  static async createGroupRequest(userId, groupName) {
    return await GroupRequest.create({
      groupName,
      userId,
      status: 'pending'
    });
  }

  // Получение всех заявок на модерации
  static async getPendingRequests() {
    return await GroupRequest.findAll({
      where: { status: 'pending' },
      include: [{
        model: User,
        as: 'user',
        attributes: ['id', 'firstName', 'lastName', 'username']
      }],
      order: [['createdAt', 'ASC']]
    });
  }

  // Одобрение заявки
  static async approveRequest(requestId, adminId) {
    const transaction = await sequelize.transaction();
    
    try {
      const request = await GroupRequest.findByPk(requestId, { transaction });
      if (!request) throw new Error('Заявка не найдена');

      // Создаем группу
      const group = await Group.create({
        name: request.groupName,
        isApproved: true
      }, { transaction });

      // Обновляем заявку
      request.status = 'approved';
      request.processedBy = adminId;
      request.processedAt = new Date();
      request.groupId = group.id; // Связываем заявку с созданной группой
      await request.save({ transaction });

      await transaction.commit();
      return { group, request };

    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
}

module.exports = GroupRequestService;