'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class GroupRequest extends Model {
    static associate(models) {
      // Заявка принадлежит пользователю, который её создал
      GroupRequest.belongsTo(models.User, {
        foreignKey: 'userId',
        as: 'user'
      });
      
      // Заявка может быть обработана администратором
      GroupRequest.belongsTo(models.User, {
        foreignKey: 'processedBy',
        as: 'admin'
      });
    }
  }
  GroupRequest.init({
    groupName: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        notEmpty: {
          msg: 'Название группы не может быть пустым'
        },
        len: {
          args: [1, 100],
          msg: 'Название группы должно быть от 1 до 100 символов'
        }
      }
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'Users',
        key: 'id'
      }
    },
    status: {
      type: DataTypes.ENUM('pending', 'approved', 'rejected'),
      defaultValue: 'pending',
      allowNull: false
    },
    processedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'Users',
        key: 'id'
      }
    },
    processedAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    rejectionReason: {
      type: DataTypes.TEXT,
      allowNull: true
    }
  }, {
    sequelize,
    modelName: 'GroupRequest',
    timestamps: true
  });
  return GroupRequest;
};